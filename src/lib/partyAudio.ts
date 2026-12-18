import { ensureZegoConfig } from '#lib/apiConfig';
import type { PartyZegoCredentials } from '#lib/party';

interface ZegoStreamInfo {
	streamID: string;
	user?: { userID?: string; userName?: string };
}

interface ZegoEngineLike {
	setLogConfig: (config: { logLevel: 'debug' | 'info' | 'warn' | 'error' | 'disable' }) => void;
	setSoundLevelDelegate: (enable: boolean, interval?: number) => void;
	on: (event: string, callback: (...args: unknown[]) => void) => void;
	off: (event: string, callback?: (...args: unknown[]) => void) => void;
	loginRoom: (
		roomID: string,
		token: string,
		user: { userID: string; userName?: string },
		config?: { userUpdate?: boolean }
	) => Promise<boolean>;
	logoutRoom: (roomID?: string) => void;
	createStream: (source?: Record<string, unknown>) => Promise<MediaStream>;
	destroyStream: (stream: MediaStream) => void;
	startPublishingStream: (streamID: string, localStream: MediaStream) => boolean;
	stopPublishingStream: (streamID: string) => boolean;
	mutePublishStreamAudio: (localStream: MediaStream, mute: boolean) => boolean;
	startPlayingStream: (streamID: string) => Promise<MediaStream>;
	stopPlayingStream: (streamID: string) => void;
	renewToken: (token: string, roomID?: string) => boolean;
	destroyEngine: () => void;
}

export interface PartyAudioCallbacks {
	onSpeakingChange: (levelsByUid: Record<string, number>) => void;
	onConnectionChange: (state: 'connecting' | 'connected' | 'disconnected') => void;
	onAudioBlockedChange: (blocked: boolean) => void;
	onTokenWillExpire: () => Promise<string | null>;
	onError: (msg: string) => void;
}

export class PartyAudioController {
	private zg: ZegoEngineLike | null = null;
	private roomId = '';
	private myUid = '';
	private localStream: MediaStream | null = null;
	private localStreamId = '';
	private isPublishing = false;
	private isMicMuted = false;
	private isSpeakerMuted = false;
	private destroyed = false;
	private publishLock: Promise<void> = Promise.resolve();

	private audioContainer: HTMLDivElement | null = null;
	private remoteAudios = new Map<string, HTMLAudioElement>();
	private remoteStreams = new Map<string, MediaStream>();
	private streamUidMap = new Map<string, string>();
	private speakingLevels: Record<string, number> = {};
	private callbacks: PartyAudioCallbacks;

	constructor(callbacks: PartyAudioCallbacks) {
		this.callbacks = callbacks;
	}

	private ensureAudioContainer(): HTMLDivElement {
		if (this.audioContainer && document.body.contains(this.audioContainer)) {
			return this.audioContainer;
		}
		const div = document.createElement('div');
		div.setAttribute('data-vibelive-zego-audio', 'true');
		div.style.display = 'none';
		document.body.appendChild(div);
		this.audioContainer = div;
		return div;
	}

	private parseUidFromStreamId(streamId: string): string {
		const prefix = `vl_${this.roomId}_`;
		return streamId.startsWith(prefix) ? streamId.slice(prefix.length) : '';
	}

	private emitSpeakingLevels() {
		if (this.destroyed) return;
		this.callbacks.onSpeakingChange({ ...this.speakingLevels });
	}

	async connect(creds: PartyZegoCredentials, username: string): Promise<void> {
		if (this.destroyed || typeof window === 'undefined') return;

		this.roomId = creds.roomId;
		this.myUid = creds.userId;
		this.callbacks.onConnectionChange('connecting');

		const cfg = await ensureZegoConfig().catch(() => ({ appId: '', serverUrl: '' }));
		const configuredAppId = Number(cfg.appId || 0);
		const serverUrl =
			cfg.serverUrl && (configuredAppId === 0 || configuredAppId === creds.appId)
				? cfg.serverUrl
				: `wss://webliveroom${creds.appId}-api.coolzcloud.com/ws`;

		const mod = await import('zego-express-engine-webrtc');
		if (this.destroyed) return;

		const ZegoCtor = (
			mod as unknown as {
				ZegoExpressEngine: new (appID: number, server: string) => ZegoEngineLike;
			}
		).ZegoExpressEngine;

		const zg = new ZegoCtor(creds.appId, serverUrl);
		this.zg = zg;

		try {
			zg.setLogConfig({ logLevel: 'error' });
			zg.setSoundLevelDelegate(true, 220);
		} catch {
			// Ignore optional delegate init issues
		}

		zg.on('roomStateUpdate', (_roomID, state) => {
			if (this.destroyed) return;
			if (state === 'CONNECTED') {
				this.callbacks.onConnectionChange('connected');
			} else if (state === 'CONNECTING') {
				this.callbacks.onConnectionChange('connecting');
			} else if (state === 'DISCONNECTED') {
				this.callbacks.onConnectionChange('disconnected');
			}
		});

		zg.on('roomStreamUpdate', (_roomID, updateType, streamList) => {
			if (this.destroyed || !Array.isArray(streamList)) return;
			const streams = streamList as ZegoStreamInfo[];
			if (updateType === 'ADD') {
				for (const item of streams) {
					const uid = item.user?.userID || this.parseUidFromStreamId(item.streamID);
					if (uid) this.streamUidMap.set(item.streamID, uid);
					if (uid === this.myUid || item.streamID === this.localStreamId) continue;
					void this.playRemoteStream(item.streamID);
				}
			} else if (updateType === 'DELETE') {
				for (const item of streams) {
					this.stopRemoteStream(item.streamID);
				}
			}
		});

		zg.on('capturedSoundLevelUpdate', (level) => {
			if (this.destroyed || !this.myUid) return;
			const num = typeof level === 'number' ? level : 0;
			const effective = this.isPublishing && !this.isMicMuted ? num : 0;
			if (effective >= 3) {
				this.speakingLevels[this.myUid] = effective;
			} else {
				delete this.speakingLevels[this.myUid];
			}
			this.emitSpeakingLevels();
		});

		zg.on('remoteSoundLevelUpdate', (rawList) => {
			if (this.destroyed || !Array.isArray(rawList)) return;
			const activeRemoteUids = new Set<string>();
			for (const entry of rawList as Array<{ streamID?: string; soundLevel?: number }>) {
				if (!entry?.streamID) continue;
				const uid =
					this.streamUidMap.get(entry.streamID) || this.parseUidFromStreamId(entry.streamID);
				if (!uid || uid === this.myUid) continue;
				const lvl = typeof entry.soundLevel === 'number' ? entry.soundLevel : 0;
				if (lvl >= 3) {
					this.speakingLevels[uid] = lvl;
					activeRemoteUids.add(uid);
				}
			}
			for (const uid of Object.keys(this.speakingLevels)) {
				if (uid !== this.myUid && !activeRemoteUids.has(uid)) {
					delete this.speakingLevels[uid];
				}
			}
			this.emitSpeakingLevels();
		});

		zg.on('tokenWillExpire', () => {
			if (this.destroyed) return;
			void (async () => {
				const nextToken = await this.callbacks.onTokenWillExpire();
				if (nextToken && this.zg && !this.destroyed) {
					try {
						this.zg.renewToken(nextToken, this.roomId);
					} catch {
						// Ignore
					}
				}
			})();
		});

		await zg.loginRoom(
			creds.roomId,
			creds.token,
			{ userID: creds.userId, userName: username || 'User' },
			{ userUpdate: true }
		);

		if (!this.destroyed) {
			this.callbacks.onConnectionChange('connected');
		}
	}

	private async playRemoteStream(streamId: string): Promise<void> {
		if (!this.zg || this.destroyed || this.remoteAudios.has(streamId)) return;
		try {
			const remoteStream = await this.zg.startPlayingStream(streamId);
			if (this.destroyed) {
				try {
					this.zg.stopPlayingStream(streamId);
				} catch {
					// Ignore
				}
				return;
			}

			const audio = document.createElement('audio');
			audio.autoplay = true;
			audio.setAttribute('playsinline', 'true');
			audio.muted = this.isSpeakerMuted;
			audio.srcObject = remoteStream;

			this.ensureAudioContainer().appendChild(audio);
			this.remoteAudios.set(streamId, audio);
			this.remoteStreams.set(streamId, remoteStream);

			try {
				await audio.play();
				this.callbacks.onAudioBlockedChange(false);
			} catch {
				this.callbacks.onAudioBlockedChange(true);
			}
		} catch {
			// Remote stream ended before attach
		}
	}

	private stopRemoteStream(streamId: string): void {
		const uid = this.streamUidMap.get(streamId);
		if (uid && uid !== this.myUid) {
			delete this.speakingLevels[uid];
			this.emitSpeakingLevels();
		}
		this.streamUidMap.delete(streamId);

		const audio = this.remoteAudios.get(streamId);
		if (audio) {
			audio.pause();
			audio.srcObject = null;
			audio.remove();
			this.remoteAudios.delete(streamId);
		}
		this.remoteStreams.delete(streamId);

		if (this.zg) {
			try {
				this.zg.stopPlayingStream(streamId);
			} catch {
				// Ignore
			}
		}
	}

	setSpeakerMuted(muted: boolean): void {
		this.isSpeakerMuted = muted;
		for (const audio of this.remoteAudios.values()) {
			audio.muted = muted;
			if (!muted && audio.paused) {
				void audio.play().catch(() => {
					this.callbacks.onAudioBlockedChange(true);
				});
			}
		}
	}

	async resumeBlockedAudio(): Promise<void> {
		let stillBlocked = false;
		for (const audio of this.remoteAudios.values()) {
			audio.muted = this.isSpeakerMuted;
			try {
				await audio.play();
			} catch {
				stillBlocked = true;
			}
		}
		this.callbacks.onAudioBlockedChange(stillBlocked);
	}

	syncSeatedMicState(shouldPublish: boolean, muted: boolean): Promise<void> {
		this.publishLock = this.publishLock
			.then(() => this.applyMicState(shouldPublish, muted))
			.catch(() => {});
		return this.publishLock;
	}

	private async applyMicState(shouldPublish: boolean, muted: boolean): Promise<void> {
		if (!this.zg || this.destroyed) return;
		this.isMicMuted = muted;

		if (!shouldPublish) {
			this.stopLocalPublish();
			return;
		}

		if (this.isPublishing && this.localStream) {
			try {
				this.zg.mutePublishStreamAudio(this.localStream, muted);
			} catch {
				// Ignore
			}
			if (muted) {
				delete this.speakingLevels[this.myUid];
				this.emitSpeakingLevels();
			}
			return;
		}

		try {
			const stream = await this.zg.createStream({
				camera: {
					video: false,
					audio: true,
					ANS: true,
					AGC: true,
					AEC: true
				}
			});
			if (this.destroyed || !this.zg) {
				try {
					stream.getTracks().forEach((t) => t.stop());
				} catch {
					// Ignore
				}
				return;
			}

			const streamId = `vl_${this.roomId}_${this.myUid}`;
			this.localStream = stream;
			this.localStreamId = streamId;
			this.zg.startPublishingStream(streamId, stream);
			this.zg.mutePublishStreamAudio(stream, this.isMicMuted);
			this.isPublishing = true;
		} catch (err) {
			this.stopLocalPublish();
			const name = err instanceof Error ? err.name : '';
			if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
				this.callbacks.onError('Mic permission denied. Allow microphone access to speak.');
			} else {
				this.callbacks.onError('Could not start microphone.');
			}
		}
	}

	private stopLocalPublish(): void {
		if (this.zg && this.localStreamId && this.isPublishing) {
			try {
				this.zg.stopPublishingStream(this.localStreamId);
			} catch {
				// Ignore
			}
		}
		if (this.localStream) {
			try {
				this.zg?.destroyStream(this.localStream);
			} catch {
				this.localStream.getTracks().forEach((t) => t.stop());
			}
			this.localStream = null;
		}
		this.localStreamId = '';
		this.isPublishing = false;
		if (this.myUid) {
			delete this.speakingLevels[this.myUid];
			this.emitSpeakingLevels();
		}
	}

	destroy(): void {
		if (this.destroyed) return;
		this.destroyed = true;

		this.stopLocalPublish();

		for (const streamId of Array.from(this.remoteAudios.keys())) {
			this.stopRemoteStream(streamId);
		}
		this.audioContainer?.remove();
		this.audioContainer = null;

		if (this.zg) {
			try {
				if (this.roomId) this.zg.logoutRoom(this.roomId);
			} catch {
				// Ignore
			}
			try {
				this.zg.destroyEngine();
			} catch {
				// Ignore
			}
			this.zg = null;
		}
	}
}
