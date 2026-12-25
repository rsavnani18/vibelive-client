import { rtdb } from '#lib/firebase';
import {
	extractYouTubeVideoId,
	parsePartyYouTubeState,
	type PartyYouTubeState
} from '#lib/partyYouTube';
import { partySession } from '#lib/stores/partySession.svelte';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import {
	onValue,
	ref as rtdbRef,
	serverTimestamp as rtdbTimestamp,
	set as rtdbSet,
	type Unsubscribe as RtdbUnsubscribe
} from 'firebase/database';

class PartyYouTubeStore {
	state = $state<PartyYouTubeState | null>(null);
	isUpdating = $state(false);

	isActive = $derived(Boolean(this.state?.videoId));

	private boundKey = '';
	private unsub: RtdbUnsubscribe | null = null;

	bindRoom(roomId: string, sessionId: string) {
		const cleanRoom = roomId.trim();
		const cleanSession = sessionId.trim();
		const nextKey = cleanRoom && cleanSession ? `${cleanRoom}:${cleanSession}` : '';

		if (nextKey === this.boundKey) return;
		this.unbind();

		if (!nextKey) return;
		this.boundKey = nextKey;

		const ytRef = rtdbRef(rtdb, `party_rooms/${cleanRoom}/youtube`);
		this.unsub = onValue(
			ytRef,
			(snap) => {
				if (!snap.exists()) {
					this.state = null;
					return;
				}
				this.state = parsePartyYouTubeState(snap.val(), cleanSession);
			},
			() => {
				this.state = null;
			}
		);
	}

	unbind() {
		if (this.unsub) {
			try {
				this.unsub();
			} catch {
				// Ignore
			}
			this.unsub = null;
		}
		this.boundKey = '';
		this.state = null;
		this.isUpdating = false;
	}

	private async writeState(
		videoId: string,
		status: 'playing' | 'paused',
		positionSec: number
	): Promise<boolean> {
		const room = partySession.room;
		const uid = partySession.myUid;
		const sid = partySession.activeSessionId;

		if (!room || !uid || !sid || !partySession.isOwner) {
			return false;
		}

		const safePos = Math.max(0, Math.min(86_400, Math.round(positionSec * 100) / 100));
		this.isUpdating = true;
		try {
			await rtdbSet(rtdbRef(rtdb, `party_rooms/${room.roomId}/youtube`), {
				videoId,
				status,
				positionSec: safePos,
				updatedAt: rtdbTimestamp(),
				sessionId: sid,
				updatedBy: uid
			});
			return true;
		} catch {
			void Haptics.notification({ type: NotificationType.Error }).catch(() => {});
			partySession.showToast('Could not update YouTube stream');
			return false;
		} finally {
			this.isUpdating = false;
		}
	}

	async ownerStartUrl(rawUrl: string): Promise<boolean> {
		if (!partySession.isOwner) {
			partySession.showToast('Only room owner can control YouTube');
			return false;
		}
		const videoId = extractYouTubeVideoId(rawUrl);
		if (!videoId) {
			void Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
			partySession.showToast('Please paste a valid YouTube URL');
			return false;
		}

		void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
		const ok = await this.writeState(videoId, 'playing', 0);
		if (ok) {
			void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
		}
		return ok;
	}

	async ownerSetPlayback(status: 'playing' | 'paused', currentSec: number): Promise<boolean> {
		if (!partySession.isOwner || !this.state?.videoId) return false;
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		return this.writeState(this.state.videoId, status, currentSec);
	}

	async ownerSeek(targetSec: number): Promise<boolean> {
		if (!partySession.isOwner || !this.state?.videoId) return false;
		return this.writeState(this.state.videoId, this.state.status, targetSec);
	}

	async ownerStop(): Promise<boolean> {
		const room = partySession.room;
		if (!room || !partySession.isOwner) return false;

		this.isUpdating = true;
		void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
		try {
			await rtdbSet(rtdbRef(rtdb, `party_rooms/${room.roomId}/youtube`), null);
			this.state = null;
			partySession.showToast('YouTube stream stopped');
			return true;
		} catch {
			partySession.showToast('Could not stop YouTube stream');
			return false;
		} finally {
			this.isUpdating = false;
		}
	}
}

export const partyYouTube = new PartyYouTubeStore();
