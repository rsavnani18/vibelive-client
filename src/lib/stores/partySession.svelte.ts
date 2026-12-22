import { goto } from '$app/navigation';
import { apiFetch } from '#lib/apiConfig';
import { auth, db, rtdb } from '#lib/firebase';
import { PartyAudioController } from '#lib/partyAudio';
import {
	PARTY_REACTION_COOLDOWN_MS,
	PARTY_REACTION_DURATION_MS,
	isValidPartyEmojiId,
	type PartySeatReaction
} from '#lib/partyEmojis';
import { parsePartyGiftEvent, type PartyGiftEvent } from '#lib/partyGifts';
import {
	PARTY_CHAT_COOLDOWN_MS,
	PARTY_HEARTBEAT_INTERVAL_MS,
	PARTY_OWNER_GRACE_MS,
	consumePendingPartyHandoff,
	createEmptySeatState,
	parsePartyChatMessage,
	parsePartyPresence,
	parsePartyRoom,
	parsePartySeat,
	sanitizePartyChatText,
	type PartyChatMessage,
	type PartyOwnerStatus,
	type PartyPresenceState,
	type PartyProfileSnapshot,
	type PartyRoom,
	type PartySeatState,
	type PartyZegoCredentials
} from '#lib/party';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { doc, onSnapshot, type Unsubscribe as FirestoreUnsubscribe } from 'firebase/firestore';
import {
	get as rtdbGet,
	onChildAdded,
	onDisconnect,
	onValue,
	orderByChild,
	push as rtdbPush,
	query as rtdbQuery,
	ref as rtdbRef,
	serverTimestamp as rtdbTimestamp,
	set as rtdbSet,
	startAt,
	update as rtdbUpdate,
	type Unsubscribe as RtdbUnsubscribe
} from 'firebase/database';

const MAX_VISIBLE_CHAT = 120;

function isOnPartyPath(): boolean {
	if (typeof window === 'undefined') return false;
	return window.location.pathname.startsWith('/party/');
}

function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
	void Haptics.impact({ style }).catch(() => {});
}

function notifyHaptic(type: NotificationType) {
	void Haptics.notification({ type }).catch(() => {});
}

class PartySessionStore {
	isLoading = $state(false);
	loadError = $state('');

	room = $state<PartyRoom | null>(null);
	myUid = $state('');
	myProfileSnap = $state<PartyProfileSnapshot | null>(null);
	activeSessionId = $state('');

	seatLayout = $state<6 | 9>(6);
	rawSeatsMap = $state<Record<string, PartySeatState>>({});
	seatReactions = $state<Record<string, PartySeatReaction>>({});
	activeGiftEvent = $state<PartyGiftEvent | null>(null);
	membersMap = $state<Record<string, PartyPresenceState>>({});
	ownerStatus = $state<PartyOwnerStatus | null>(null);
	ownerOfflineRemSec = $state(0);

	chatMessages = $state<PartyChatMessage[]>([]);
	isSendingChat = $state(false);

	speakerMuted = $state(false);
	audioState = $state<'connecting' | 'connected' | 'disconnected'>('disconnected');
	audioBlocked = $state(false);
	speakingLevels = $state<Record<string, number>>({});

	seatBusy = $state(false);
	isExiting = $state(false);
	ownerFollowLoaded = $state(false);
	isFollowingOwner = $state(false);
	isFollowingOwnerBusy = $state(false);
	toastMsg = $state('');

	isOwner = $derived(Boolean(this.room && this.myUid && this.room.ownerUid === this.myUid));

	orderedSeats = $derived.by(() => {
		const list: PartySeatState[] = [];
		for (let i = 1; i <= this.seatLayout; i++) {
			const key = `seat_${i}`;
			list.push(this.rawSeatsMap[key] ?? createEmptySeatState(i));
		}
		return list;
	});

	mySeat = $derived(this.orderedSeats.find((s) => s.uid === this.myUid) ?? null);

	isLocalSpeaking = $derived(
		Boolean(
			this.mySeat &&
				!this.mySeat.muted &&
				!this.mySeat.mutedByOwner &&
				(this.speakingLevels[this.myUid] ?? 0) >= 3
		)
	);

	membersList = $derived(Object.values(this.membersMap));
	totalOnlineCount = $derived(Math.max(this.membersList.length, this.room ? 1 : 0));

	private audioController: PartyAudioController | null = null;
	private serverOffsetMs = 0;
	private lastChatSentAt = 0;
	private lastReactionSentAt = 0;
	private lastPresenceHealAt = 0;
	private rtdbUnsubs: RtdbUnsubscribe[] = [];
	private fsRoomUnsub: FirestoreUnsubscribe | null = null;
	private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
	private graceTimer: ReturnType<typeof setInterval> | null = null;
	private guestCheckTimer: ReturnType<typeof setInterval> | null = null;
	private verifyCloseRetryTimer: ReturnType<typeof setTimeout> | null = null;
	private presenceHealTimer: ReturnType<typeof setTimeout> | null = null;
	private toastTimer: ReturnType<typeof setTimeout> | null = null;
	private reactionTimers = new Map<string, ReturnType<typeof setTimeout>>();
	private seenReactionSigs = new Map<string, string>();
	private seenChatIds = new Set<string>();
	private seenGiftEventIds = new Set<string>();
	private verifyCloseInFlight = false;
	private intentionallyEnded = false;
	private handlingRemoteEnd = false;
	private previousMySeatKey = '';
	private joinSeq = 0;
	private globalListenersBound = false;

	private readonly resumeOnGesture = () => {
		if (this.audioBlocked && this.audioController) {
			void this.audioController.resumeBlockedAudio();
		}
	};

	private readonly handleVisibilityOrOnline = () => {
		if (
			typeof document !== 'undefined' &&
			document.visibilityState === 'visible' &&
			this.room &&
			!this.handlingRemoteEnd &&
			!this.intentionallyEnded
		) {
			if (this.myProfileSnap && !this.membersMap[this.myProfileSnap.uid]) {
				void this.restoreMyPresence(this.isOwner);
			}
			if (!this.isOwner) {
				void this.callVerifyOrCloseOnce(this.room.roomId, this.activeSessionId);
			}
		}
	};

	private bindGlobalListeners() {
		if (typeof window === 'undefined' || this.globalListenersBound) return;
		this.globalListenersBound = true;
		window.addEventListener('pointerdown', this.resumeOnGesture, { passive: true });
		document.addEventListener('visibilitychange', this.handleVisibilityOrOnline);
		window.addEventListener('online', this.handleVisibilityOrOnline);
	}

	private unbindGlobalListeners() {
		if (typeof window === 'undefined' || !this.globalListenersBound) return;
		this.globalListenersBound = false;
		window.removeEventListener('pointerdown', this.resumeOnGesture);
		document.removeEventListener('visibilitychange', this.handleVisibilityOrOnline);
		window.removeEventListener('online', this.handleVisibilityOrOnline);
	}

	showToast(msg: string) {
		if (this.toastTimer) clearTimeout(this.toastTimer);
		this.toastMsg = msg;
		this.toastTimer = setTimeout(() => {
			if (this.toastMsg === msg) this.toastMsg = '';
		}, 2500);
	}

	getServerNowMs(): number {
		return Date.now() + this.serverOffsetMs;
	}

	finishGiftEvent(eventId: string) {
		if (this.activeGiftEvent?.eventId === eventId) {
			this.activeGiftEvent = null;
		}
	}

	private clearReactionForSeat(seatKey: string) {
		const timer = this.reactionTimers.get(seatKey);
		if (timer) {
			clearTimeout(timer);
			this.reactionTimers.delete(seatKey);
		}
		if (this.seatReactions[seatKey]) {
			const next = { ...this.seatReactions };
			delete next[seatKey];
			this.seatReactions = next;
		}
	}

	private clearAllReactions() {
		for (const timer of this.reactionTimers.values()) {
			clearTimeout(timer);
		}
		this.reactionTimers.clear();
		this.seenReactionSigs.clear();
		this.seatReactions = {};
	}

	private syncAudioMicState() {
		if (!this.audioController || this.audioState !== 'connected') return;
		const seat = this.mySeat;
		const shouldPublish = Boolean(seat);
		const muted = !seat || seat.muted || seat.mutedByOwner;
		void this.audioController.syncSeatedMicState(shouldPublish, muted);
	}

	private teardownAudio() {
		if (this.audioController) {
			this.audioController.destroy();
			this.audioController = null;
		}
		this.audioState = 'disconnected';
		this.audioBlocked = false;
		this.speakingLevels = {};
	}

	private clearRealtimeListeners() {
		for (const unsub of this.rtdbUnsubs) {
			try {
				unsub();
			} catch {
				// Ignore
			}
		}
		this.rtdbUnsubs = [];
		if (this.fsRoomUnsub) {
			try {
				this.fsRoomUnsub();
			} catch {
				// Ignore
			}
			this.fsRoomUnsub = null;
		}
		if (this.heartbeatTimer) {
			clearInterval(this.heartbeatTimer);
			this.heartbeatTimer = null;
		}
		if (this.graceTimer) {
			clearInterval(this.graceTimer);
			this.graceTimer = null;
		}
		if (this.guestCheckTimer) {
			clearInterval(this.guestCheckTimer);
			this.guestCheckTimer = null;
		}
		if (this.verifyCloseRetryTimer) {
			clearTimeout(this.verifyCloseRetryTimer);
			this.verifyCloseRetryTimer = null;
		}
		if (this.presenceHealTimer) {
			clearTimeout(this.presenceHealTimer);
			this.presenceHealTimer = null;
		}
		this.clearAllReactions();
		this.verifyCloseInFlight = false;
	}

	private resetRoomState() {
		this.teardownAudio();
		this.clearRealtimeListeners();
		this.unbindGlobalListeners();
		this.room = null;
		this.myProfileSnap = null;
		this.activeSessionId = '';
		this.rawSeatsMap = {};
		this.membersMap = {};
		this.ownerStatus = null;
		this.ownerOfflineRemSec = 0;
		this.chatMessages = [];
		this.seenChatIds.clear();
		this.activeGiftEvent = null;
		this.seenGiftEventIds.clear();
		this.lastReactionSentAt = 0;
		this.ownerFollowLoaded = false;
		this.isFollowingOwner = false;
		this.isFollowingOwnerBusy = false;
		this.seatBusy = false;
		this.isExiting = false;
		this.previousMySeatKey = '';
		this.loadError = '';
		this.isLoading = false;
	}

	private handleRoomEndedRemotely() {
		if (this.handlingRemoteEnd) return;
		this.handlingRemoteEnd = true;
		this.intentionallyEnded = true;
		const wasGuest = !this.isOwner;
		const onPartyScreen = isOnPartyPath();

		this.resetRoomState();

		if (onPartyScreen) {
			void goto(wasGuest ? '/home?ended=1' : '/home', { replace: true });
		} else if (wasGuest) {
			this.showToast('Host ended the party room');
		}
	}

	private pushChatLocal(msg: PartyChatMessage) {
		if (this.seenChatIds.has(msg.id)) return;
		this.seenChatIds.add(msg.id);
		const next = [...this.chatMessages, msg];
		this.chatMessages = next.length > MAX_VISIBLE_CHAT ? next.slice(-MAX_VISIBLE_CHAT) : next;
	}

	private buildPresencePayload(
		snap: PartyProfileSnapshot,
		role: 'owner' | 'speaker' | 'audience'
	): Record<string, unknown> {
		const payload: Record<string, unknown> = {
			uid: snap.uid,
			userId: snap.userId,
			username: snap.username,
			role,
			onlineAt: rtdbTimestamp()
		};
		if (typeof snap.avatarUrl === 'string') payload.avatarUrl = snap.avatarUrl;
		if (typeof snap.gender === 'string') payload.gender = snap.gender;
		if (typeof snap.richLevel === 'number') payload.richLevel = snap.richLevel;
		if (typeof snap.charmLevel === 'number') payload.charmLevel = snap.charmLevel;
		return payload;
	}

	private async restoreMyPresence(forceOwnerStatus = false): Promise<boolean> {
		if (
			!this.room ||
			!this.myProfileSnap ||
			!this.activeSessionId ||
			this.handlingRemoteEnd ||
			this.intentionallyEnded
		) {
			return false;
		}

		const rid = this.room.roomId;
		const sid = this.activeSessionId;
		const snap = this.myProfileSnap;
		const isRoomOwner = this.isOwner;
		const role: 'owner' | 'speaker' | 'audience' = isRoomOwner
			? 'owner'
			: this.mySeat || this.previousMySeatKey
				? 'speaker'
				: 'audience';

		const myPresenceRef = rtdbRef(rtdb, `party_rooms/${rid}/presence/${snap.uid}`);
		this.lastPresenceHealAt = Date.now();

		try {
			await onDisconnect(myPresenceRef)
				.remove()
				.catch(() => {});
			try {
				await rtdbSet(myPresenceRef, this.buildPresencePayload(snap, role));
			} catch {
				if (role === 'speaker') {
					await rtdbSet(myPresenceRef, this.buildPresencePayload(snap, 'audience'));
				} else {
					return false;
				}
			}

			if (isRoomOwner && forceOwnerStatus) {
				const ownerStatusRef = rtdbRef(rtdb, `party_rooms/${rid}/ownerStatus`);
				await onDisconnect(ownerStatusRef)
					.set({
						online: false,
						lastSeen: rtdbTimestamp(),
						offlineAt: rtdbTimestamp(),
						sessionId: sid
					})
					.catch(() => {});
				await rtdbSet(ownerStatusRef, {
					online: true,
					lastSeen: rtdbTimestamp(),
					offlineAt: 0,
					sessionId: sid
				}).catch(() => {});
			}

			return true;
		} catch {
			return false;
		}
	}

	private buildSeatOccupantPayload(
		seatNumber: number,
		snap: PartyProfileSnapshot,
		asOwner: boolean
	): Record<string, unknown> {
		return {
			seatNumber,
			uid: snap.uid,
			userId: snap.userId,
			username: snap.username,
			avatarUrl: snap.avatarUrl ?? '',
			gender: snap.gender ?? '',
			richLevel: Number(snap.richLevel ?? 0),
			charmLevel: Number(snap.charmLevel ?? 0),
			isOwner: asOwner,
			muted: false,
			mutedByOwner: false,
			locked: false,
			giftCount: 0,
			joinedAt: rtdbTimestamp()
		};
	}

	private buildClearedSeatPayload(seat: PartySeatState, lockState: boolean): Record<string, unknown> {
		return {
			seatNumber: seat.seatNumber,
			locked: lockState,
			giftCount: 0
		};
	}

	private async fetchFreshZegoToken(targetRoomId: string): Promise<string | null> {
		const currentUser = auth.currentUser;
		if (!currentUser) return null;
		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch('/party/token', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({ roomId: targetRoomId })
			});
			const data = await res.json().catch(() => ({}));
			if (res.ok && data?.zego?.token) {
				return String(data.zego.token);
			}
		} catch {
			// Ignore
		}
		return null;
	}

	private async initZegoVoice(creds: PartyZegoCredentials, username: string) {
		this.teardownAudio();
		const controller = new PartyAudioController({
			onSpeakingChange: (levels) => {
				this.speakingLevels = levels;
			},
			onConnectionChange: (state) => {
				this.audioState = state;
				if (state === 'connected') {
					this.syncAudioMicState();
				}
			},
			onAudioBlockedChange: (blocked) => {
				this.audioBlocked = blocked;
			},
			onTokenWillExpire: () => this.fetchFreshZegoToken(creds.roomId),
			onError: (msg) => this.showToast(msg)
		});
		controller.setSpeakerMuted(this.speakerMuted);
		this.audioController = controller;

		try {
			await controller.connect(creds, username);
			this.syncAudioMicState();
		} catch {
			if (!this.handlingRemoteEnd) {
				this.audioState = 'disconnected';
				this.showToast('Voice connection failed. Tap menu → Refresh.');
			}
		}
	}

	private async loadOwnerFollowStatus(ownerUserId: string) {
		this.ownerFollowLoaded = false;
		const currentUser = auth.currentUser;
		if (!currentUser || !ownerUserId) return;
		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch(`/users/profile/${encodeURIComponent(ownerUserId)}`, {
				headers: { Authorization: `Bearer ${idToken}` }
			});
			const data = await res.json().catch(() => ({}));
			if (res.ok && data?.profile) {
				this.isFollowingOwner = Boolean(data.profile.isFollowing);
			}
		} catch {
			// Leave hidden
		} finally {
			this.ownerFollowLoaded = true;
		}
	}

	private async sendHeartbeat() {
		if (!this.room || !this.isOwner || this.intentionallyEnded || this.handlingRemoteEnd) return;
		const currentUser = auth.currentUser;
		if (!currentUser) return;
		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch('/party/heartbeat', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({
					roomId: this.room.roomId,
					sessionId: this.activeSessionId
				})
			});
			if (res.status === 410 || res.status === 409) {
				this.handleRoomEndedRemotely();
			}
		} catch {
			// Next heartbeat retries
		}
	}

	private async callVerifyOrCloseOnce(targetRoomId: string, sessionId: string) {
		if (this.verifyCloseInFlight || this.handlingRemoteEnd) return;
		this.verifyCloseInFlight = true;
		if (this.verifyCloseRetryTimer) {
			clearTimeout(this.verifyCloseRetryTimer);
			this.verifyCloseRetryTimer = null;
		}
		const currentUser = auth.currentUser;
		if (!currentUser) {
			this.verifyCloseInFlight = false;
			return;
		}
		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch('/party/verify-or-close', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({ roomId: targetRoomId })
			});
			const data = await res.json().catch(() => ({}));
			if (res.ok && data && data.isActive === false) {
				this.handleRoomEndedRemotely();
				return;
			}
			if (res.ok && data && typeof data.remainingMs === 'number' && data.remainingMs > 0) {
				const retryDelay = Math.min(Math.max(data.remainingMs + 500, 1000), 15000);
				this.verifyCloseRetryTimer = setTimeout(() => {
					this.verifyCloseRetryTimer = null;
					if (!this.handlingRemoteEnd && this.activeSessionId === sessionId) {
						void this.callVerifyOrCloseOnce(targetRoomId, sessionId);
					}
				}, retryDelay);
			}
		} catch {
			// Next watcher tick retries
		} finally {
			this.verifyCloseInFlight = false;
		}
	}

	private startOwnerGraceWatcher() {
		if (this.graceTimer) clearInterval(this.graceTimer);
		this.graceTimer = setInterval(() => {
			if (!this.room || this.isOwner || this.handlingRemoteEnd) {
				this.ownerOfflineRemSec = 0;
				return;
			}
			const st = this.ownerStatus;
			if (!st || st.sessionId !== this.activeSessionId || st.online || !st.offlineAt) {
				this.ownerOfflineRemSec = 0;
				return;
			}
			const estNow = Date.now() + this.serverOffsetMs;
			const remMs = PARTY_OWNER_GRACE_MS - (estNow - st.offlineAt);
			if (remMs <= 0) {
				this.ownerOfflineRemSec = 0;
				void this.callVerifyOrCloseOnce(this.room.roomId, this.activeSessionId);
			} else {
				this.ownerOfflineRemSec = Math.ceil(remMs / 1000);
			}
		}, 1000);
	}

	private async syncRtdbSession(
		activeRoom: PartyRoom,
		uid: string,
		apiServerTimeMs: number,
		zegoCreds: PartyZegoCredentials,
		mySeq: number
	) {
		const isRoomOwner = activeRoom.ownerUid === uid;

		try {
			const offsetSnap = await Promise.race([
				rtdbGet(rtdbRef(rtdb, '.info/serverTimeOffset')),
				new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))
			]);
			if (offsetSnap && typeof offsetSnap.val() === 'number') {
				this.serverOffsetMs = offsetSnap.val();
			} else if (apiServerTimeMs > 0) {
				this.serverOffsetMs = apiServerTimeMs - Date.now();
			}
		} catch {
			if (apiServerTimeMs > 0) {
				this.serverOffsetMs = apiServerTimeMs - Date.now();
			}
		}

		if (mySeq !== this.joinSeq) return;

		const profSnap = await rtdbGet(rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/profiles/${uid}`));
		if (mySeq !== this.joinSeq) return;
		if (!profSnap.exists()) {
			throw new Error('Unable to verify room profile snapshot.');
		}
		const profVal = profSnap.val() as Record<string, unknown>;
		const snapObj: PartyProfileSnapshot = {
			uid: String(profVal.uid || uid),
			userId: String(profVal.userId || ''),
			username: String(profVal.username || 'User'),
			avatarUrl: String(profVal.avatarUrl || ''),
			gender: String(profVal.gender || '').toLowerCase(),
			richLevel: Number(profVal.richLevel ?? 0),
			charmLevel: Number(profVal.charmLevel ?? 0),
			sessionId: String(profVal.sessionId || activeRoom.sessionId),
			updatedAt: Number(profVal.updatedAt ?? 0)
		};
		this.myProfileSnap = snapObj;

		let initialRole: 'owner' | 'speaker' | 'audience' = isRoomOwner ? 'owner' : 'audience';
		if (!isRoomOwner) {
			try {
				const curSeatSnap = await rtdbGet(
					rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/user_seat/${uid}`)
				);
				if (curSeatSnap.exists() && typeof curSeatSnap.val() === 'string') {
					initialRole = 'speaker';
					this.previousMySeatKey = curSeatSnap.val();
				}
			} catch {
				// Default audience
			}
		}

		const myPresenceRef = rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/presence/${uid}`);
		await onDisconnect(myPresenceRef).remove();
		await rtdbSet(myPresenceRef, this.buildPresencePayload(snapObj, initialRole));
		this.lastPresenceHealAt = Date.now();

		if (isRoomOwner) {
			const ownerStatusRef = rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/ownerStatus`);
			await onDisconnect(ownerStatusRef).set({
				online: false,
				lastSeen: rtdbTimestamp(),
				offlineAt: rtdbTimestamp(),
				sessionId: activeRoom.sessionId
			});
			await rtdbSet(ownerStatusRef, {
				online: true,
				lastSeen: rtdbTimestamp(),
				offlineAt: 0,
				sessionId: activeRoom.sessionId
			});
		}

		if (mySeq !== this.joinSeq) return;

		// Ephemeral chat & active gift start clean on every fresh room entry
		this.chatMessages = [];
		this.seenChatIds.clear();
		this.activeGiftEvent = null;
		this.seenGiftEventIds.clear();
		this.pushChatLocal({
			id: `admin_welcome_${Date.now()}`,
			type: 'admin',
			sessionId: activeRoom.sessionId,
			senderUid: 'admin',
			senderUserId: '',
			senderName: 'Admin',
			senderRichLevel: 0,
			text: `@${snapObj.username} Welcome to VibeLive! Keep it friendly — no nudity, hate, or harassment.`,
			createdAt: Date.now()
		});

		const joinServerMs = Date.now() + this.serverOffsetMs - 200;

		// Warm RTDB meta from server first so stale cached meta from a previous session never false-redirects
		const metaRef = rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/meta`);
		let rtdbConfirmedActiveSession = false;
		try {
			const freshMetaSnap = await rtdbGet(metaRef);
			if (mySeq !== this.joinSeq) return;
			if (!freshMetaSnap.exists()) {
				this.handleRoomEndedRemotely();
				return;
			}
			const fm = freshMetaSnap.val() as Record<string, unknown>;
			if (fm.isActive !== true || String(fm.sessionId || '') !== activeRoom.sessionId) {
				this.handleRoomEndedRemotely();
				return;
			}
			rtdbConfirmedActiveSession = true;
		} catch {
			// Fallback to live listener below if initial one-shot read fails transiently
		}

		// Auto-restore presence + onDisconnect whenever RTDB WebSocket reconnects after a mobile network blip
		let sawRtdbDisconnect = false;
		const connectedUnsub = onValue(rtdbRef(rtdb, '.info/connected'), (snap) => {
			const connected = snap.val() === true;
			if (!connected) {
				sawRtdbDisconnect = true;
				return;
			}
			if (!sawRtdbDisconnect) return;
			sawRtdbDisconnect = false;
			if (
				mySeq !== this.joinSeq ||
				this.handlingRemoteEnd ||
				this.intentionallyEnded ||
				!this.room ||
				this.room.roomId !== activeRoom.roomId
			) {
				return;
			}
			void this.restoreMyPresence(true);
		});

		const serverOffsetUnsub = onValue(
			rtdbRef(rtdb, '.info/serverTimeOffset'),
			(snap) => {
				const val = snap.val();
				if (typeof val === 'number' && Number.isFinite(val)) {
					this.serverOffsetMs = val;
				}
			},
			() => {}
		);

		const metaUnsub = onValue(
			metaRef,
			(snap) => {
				if (!snap.exists()) {
					if (rtdbConfirmedActiveSession) {
						this.handleRoomEndedRemotely();
					}
					return;
				}
				const m = snap.val() as Record<string, unknown>;
				const isCurrentLive =
					m.isActive === true && String(m.sessionId || '') === activeRoom.sessionId;

				if (!isCurrentLive) {
					if (rtdbConfirmedActiveSession) {
						this.handleRoomEndedRemotely();
					} else {
						// Verify once against server before redirecting on stale local RTDB cache
						void rtdbGet(metaRef)
							.then((checkSnap) => {
								if (!checkSnap.exists()) {
									this.handleRoomEndedRemotely();
									return;
								}
								const cm = checkSnap.val() as Record<string, unknown>;
								if (cm.isActive !== true || String(cm.sessionId || '') !== activeRoom.sessionId) {
									this.handleRoomEndedRemotely();
								} else {
									rtdbConfirmedActiveSession = true;
								}
							})
							.catch(() => {});
					}
					return;
				}

				rtdbConfirmedActiveSession = true;
				const nextLayout: 6 | 9 = Number(m.seatLayout) === 9 ? 9 : 6;
				this.seatLayout = nextLayout;
				if (this.room) {
					this.room = {
						...this.room,
						ownerUsername:
							typeof m.ownerUsername === 'string' ? m.ownerUsername : this.room.ownerUsername,
						ownerAvatarUrl:
							typeof m.ownerAvatarUrl === 'string' ? m.ownerAvatarUrl : this.room.ownerAvatarUrl,
						thumbnailUrl:
							typeof m.thumbnailUrl === 'string' ? m.thumbnailUrl : this.room.thumbnailUrl,
						seatLayout: nextLayout
					};
				}
			},
			() => {
				this.handleRoomEndedRemotely();
			}
		);

		// Redundant Firestore listener (ignores stale local cache from /create-party getDoc)
		this.fsRoomUnsub = onSnapshot(
			doc(db, 'party_rooms', activeRoom.roomId),
			(snap) => {
				if (snap.metadata.fromCache) return;
				if (!snap.exists()) {
					this.handleRoomEndedRemotely();
					return;
				}
				const d = snap.data() as Record<string, unknown>;
				if (d.isActive !== true || String(d.sessionId || '') !== activeRoom.sessionId) {
					this.handleRoomEndedRemotely();
				}
			},
			() => {
				this.handleRoomEndedRemotely();
			}
		);

		const ownerStatusUnsub = onValue(
			rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/ownerStatus`),
			(snap) => {
				if (!snap.exists()) {
					this.ownerStatus = null;
					if (!isRoomOwner && !this.handlingRemoteEnd) {
						void this.callVerifyOrCloseOnce(activeRoom.roomId, activeRoom.sessionId);
					}
					return;
				}
				const v = snap.val() as Record<string, unknown>;
				this.ownerStatus = {
					online: Boolean(v.online),
					lastSeen: Number(v.lastSeen ?? 0),
					offlineAt: Number(v.offlineAt ?? 0),
					sessionId: String(v.sessionId || '')
				};
			},
			() => {
				this.handleRoomEndedRemotely();
			}
		);

		const presenceUnsub = onValue(
			rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/presence`),
			(snap) => {
				const raw = snap.val() as Record<string, unknown> | null;
				const next: Record<string, PartyPresenceState> = {};
				if (raw) {
					for (const [k, v] of Object.entries(raw)) {
						const parsed = parsePartyPresence(k, v);
						if (parsed) next[k] = parsed;
					}
				}
				this.membersMap = next;

				if (next[uid]) {
					if (this.presenceHealTimer) {
						clearTimeout(this.presenceHealTimer);
						this.presenceHealTimer = null;
					}
				} else if (
					!this.handlingRemoteEnd &&
					!this.intentionallyEnded &&
					mySeq === this.joinSeq &&
					!this.presenceHealTimer
				) {
					// Debounced self-heal if onDisconnect stripped our presence during a brief socket flap
					this.presenceHealTimer = setTimeout(() => {
						this.presenceHealTimer = null;
						if (
							!this.membersMap[uid] &&
							!this.handlingRemoteEnd &&
							!this.intentionallyEnded &&
							mySeq === this.joinSeq &&
							Date.now() - this.lastPresenceHealAt > 2000
						) {
							void this.restoreMyPresence(isRoomOwner);
						}
					}, 650);
				}
			},
			() => {
				this.handleRoomEndedRemotely();
			}
		);

		const seatsUnsub = onValue(
			rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/seats`),
			(snap) => {
				const raw = snap.val() as Record<string, unknown> | null;
				const next: Record<string, PartySeatState> = {};
				for (let i = 1; i <= 9; i++) {
					const key = `seat_${i}`;
					const parsedSeat = parsePartySeat(i, raw?.[key]);
					next[key] = parsedSeat;
					// Immediately clear any active reaction if the seat occupant changed or left
					const activeReaction = this.seatReactions[key];
					if (activeReaction && (!parsedSeat.uid || parsedSeat.uid !== activeReaction.uid)) {
						this.clearReactionForSeat(key);
					}
				}
				this.rawSeatsMap = next;
				this.syncAudioMicState();
			},
			() => {
				this.handleRoomEndedRemotely();
			}
		);

		const reactionsUnsub = onValue(
			rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/seat_reactions`),
			(snap) => {
				const raw = snap.val() as Record<string, unknown> | null;
				if (!raw) return;

				const estNow = Date.now() + this.serverOffsetMs;
				for (const [seatKey, val] of Object.entries(raw)) {
					if (!/^seat_[1-9]$/.test(seatKey) || !val || typeof val !== 'object') continue;
					const r = val as Record<string, unknown>;
					const rUid = typeof r.uid === 'string' ? r.uid.trim() : '';
					const emojiId = typeof r.emojiId === 'string' ? r.emojiId.trim() : '';
					const sessionId = typeof r.sessionId === 'string' ? r.sessionId.trim() : '';
					const createdAt = Number(r.createdAt ?? 0);

					if (
						!rUid ||
						!isValidPartyEmojiId(emojiId) ||
						sessionId !== activeRoom.sessionId ||
						!Number.isFinite(createdAt) ||
						createdAt <= 0
					) {
						continue;
					}

					const sig = `${rUid}:${emojiId}:${createdAt}`;
					if (this.seenReactionSigs.get(seatKey) === sig) continue;

					// Ignore RTDB serverTimestamp confirmation of the exact same write so Lottie never flickers/restarts
					const existing = this.seatReactions[seatKey];
					if (
						existing &&
						existing.uid === rUid &&
						existing.emojiId === emojiId &&
						Math.abs(createdAt - existing.createdAt) < 1000
					) {
						this.seenReactionSigs.set(seatKey, sig);
						continue;
					}

					const ageMs = estNow - createdAt;
					this.seenReactionSigs.set(seatKey, sig);

					// Ignore stale reactions from earlier in the session
					if (ageMs > PARTY_REACTION_DURATION_MS + 1000) {
						continue;
					}

					const durationMs =
						ageMs < 0
							? PARTY_REACTION_DURATION_MS
							: Math.max(700, Math.min(PARTY_REACTION_DURATION_MS, PARTY_REACTION_DURATION_MS - ageMs));

					const prevTimer = this.reactionTimers.get(seatKey);
					if (prevTimer) clearTimeout(prevTimer);

					this.seatReactions = {
						...this.seatReactions,
						[seatKey]: {
							seatKey,
							uid: rUid,
							emojiId,
							sessionId,
							createdAt
						}
					};

					const timer = setTimeout(() => {
						this.reactionTimers.delete(seatKey);
						const cur = this.seatReactions[seatKey];
						if (cur && cur.createdAt === createdAt && cur.uid === rUid) {
							const updated = { ...this.seatReactions };
							delete updated[seatKey];
							this.seatReactions = updated;
						}
					}, durationMs);
					this.reactionTimers.set(seatKey, timer);
				}
			},
			() => {}
		);

		const mySeatUnsub = onValue(
			rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/user_seat/${uid}`),
			(snap) => {
				const nextKey = snap.exists() && typeof snap.val() === 'string' ? snap.val() : '';
				if (!isRoomOwner && this.previousMySeatKey && !nextKey) {
					void rtdbUpdate(myPresenceRef, { role: 'audience' }).catch(() => {});
				}
				this.previousMySeatKey = nextKey;
			},
			() => {}
		);

		const chatQuery = rtdbQuery(
			rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/chat`),
			orderByChild('createdAt'),
			startAt(joinServerMs)
		);
		const chatUnsub = onChildAdded(
			chatQuery,
			(snap) => {
				if (!snap.key) return;
				const msg = parsePartyChatMessage(snap.key, snap.val());
				if (!msg) return;
				if (msg.sessionId && msg.sessionId !== activeRoom.sessionId) return;
				this.pushChatLocal(msg);
			},
			() => {}
		);

		// Direct live slot listener: instant User A -> User B sync, mid-animation catch-up, & instant interrupt on 2nd gift
		const giftEventsUnsub = onValue(
			rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/gift_events/current`),
			(snap) => {
				if (!snap.exists()) return;
				const evt = parsePartyGiftEvent('current', snap.val());
				if (!evt) return;
				if (evt.sessionId && evt.sessionId !== activeRoom.sessionId) return;
				if (this.seenGiftEventIds.has(evt.eventId)) return;

				const estNow = Date.now() + this.serverOffsetMs;
				// Up to 25s window so mid-animation joiners catch up in exact sync; ignore older finished gifts
				if (evt.createdAt > 0 && estNow - evt.createdAt > 25_000) {
					this.seenGiftEventIds.add(evt.eventId);
					return;
				}

				this.seenGiftEventIds.add(evt.eventId);
				this.activeGiftEvent = evt;
			},
			() => {}
		);

		this.rtdbUnsubs.push(
			connectedUnsub,
			serverOffsetUnsub,
			metaUnsub,
			ownerStatusUnsub,
			presenceUnsub,
			seatsUnsub,
			reactionsUnsub,
			mySeatUnsub,
			chatUnsub,
			giftEventsUnsub
		);

		if (isRoomOwner) {
			this.heartbeatTimer = setInterval(() => {
				void this.sendHeartbeat();
			}, PARTY_HEARTBEAT_INTERVAL_MS);
		} else {
			this.startOwnerGraceWatcher();
			void this.loadOwnerFollowStatus(activeRoom.ownerUserId);
			this.guestCheckTimer = setInterval(() => {
				if (this.handlingRemoteEnd || !this.room) return;
				void (async () => {
					try {
						const checkMeta = await rtdbGet(rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/meta`));
						if (!checkMeta.exists()) {
							this.handleRoomEndedRemotely();
							return;
						}
						const mv = checkMeta.val() as Record<string, unknown>;
						if (mv.isActive !== true || String(mv.sessionId || '') !== activeRoom.sessionId) {
							this.handleRoomEndedRemotely();
						}
					} catch {
						void this.callVerifyOrCloseOnce(activeRoom.roomId, activeRoom.sessionId);
					}
				})();
			}, 12_000);
		}

		this.bindGlobalListeners();
		void this.initZegoVoice(zegoCreds, snapObj.username);
	}

	async joinOrAttach(targetRoomId: string, forceRefresh = false): Promise<void> {
		const cleanId = targetRoomId.trim();
		const firebaseUser = auth.currentUser;
		if (!firebaseUser) {
			await goto('/login', { replace: true });
			return;
		}
		if (!/^\d{9}$/.test(cleanId)) {
			await goto('/home', { replace: true });
			return;
		}

		// Already live in this exact room (e.g. expanding back from PiP) -> instant attach!
		if (
			!forceRefresh &&
			this.room &&
			this.room.roomId === cleanId &&
			this.myUid === firebaseUser.uid &&
			!this.loadError &&
			!this.handlingRemoteEnd
		) {
			this.isLoading = false;
			return;
		}

		// Switching from another active PiP room
		if (this.room && this.room.roomId !== cleanId) {
			if (this.isOwner) {
				this.showToast('End your live party room before joining another room.');
				await goto('/home', { replace: true });
				return;
			}
			await this.leaveAsGuestOnly();
		}

		const mySeq = ++this.joinSeq;
		this.teardownAudio();
		this.clearRealtimeListeners();
		this.isLoading = true;
		this.loadError = '';
		this.intentionallyEnded = false;
		this.handlingRemoteEnd = false;
		this.myUid = firebaseUser.uid;

		try {
			let activeRoom: PartyRoom;
			let zegoCreds: PartyZegoCredentials;
			let apiServerTimeMs = 0;

			const handoff = !forceRefresh ? consumePendingPartyHandoff(cleanId) : null;
			if (handoff) {
				activeRoom = handoff.room;
				zegoCreds = handoff.zego;
				apiServerTimeMs = handoff.serverTimeMs;
			} else {
				const idToken = await firebaseUser.getIdToken();
				const res = await apiFetch('/party/token', {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						Authorization: `Bearer ${idToken}`
					},
					body: JSON.stringify({ roomId: cleanId })
				});
				const data = await res.json().catch(() => ({}));

				if (mySeq !== this.joinSeq) return;

				if (res.status === 401 || (res.status === 403 && data?.code === 'ACCOUNT_SUSPENDED')) {
					const { logoutUser } = await import('#lib/auth');
					await logoutUser();
					await goto('/login', { replace: true });
					return;
				}
				if (res.status === 404 || res.status === 410) {
					this.resetRoomState();
					await goto('/home', { replace: true });
					return;
				}
				if (!res.ok || !data?.room || !data?.zego) {
					throw new Error(data.error || 'Unable to enter party room.');
				}

				activeRoom = parsePartyRoom(
					String(data.room.roomId || cleanId),
					data.room as Record<string, unknown>
				);
				zegoCreds = data.zego as PartyZegoCredentials;
				apiServerTimeMs = Number(data.serverTimeMs || Date.now());
			}

			if (mySeq !== this.joinSeq) return;

			this.room = activeRoom;
			this.seatLayout = activeRoom.seatLayout;
			this.activeSessionId = activeRoom.sessionId;

			await this.syncRtdbSession(activeRoom, firebaseUser.uid, apiServerTimeMs, zegoCreds, mySeq);
		} catch (err: unknown) {
			if (mySeq !== this.joinSeq) return;
			this.loadError = err instanceof Error ? err.message : 'Unable to join party room.';
		} finally {
			if (mySeq === this.joinSeq) {
				this.isLoading = false;
			}
		}
	}

	private async leaveAsGuestOnly() {
		const rid = this.room?.roomId;
		const uid = this.myUid;
		const seatSnapshot = this.mySeat;
		this.intentionallyEnded = true;
		this.resetRoomState();

		if (!rid || !uid) return;
		try {
			const updates: Record<string, unknown> = {
				[`presence/${uid}`]: null
			};
			if (seatSnapshot && seatSnapshot.seatNumber >= 2) {
				updates[`seats/seat_${seatSnapshot.seatNumber}`] = this.buildClearedSeatPayload(
					seatSnapshot,
					seatSnapshot.locked
				);
				updates[`user_seat/${uid}`] = null;
			}
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${rid}`), updates);
		} catch {
			// Best effort
		}
	}

	async exitOrEndRoom(redirectHome = true): Promise<boolean> {
		if (this.isExiting) return false;
		if (!this.room) return true;

		this.isExiting = true;
		tapHaptic(ImpactStyle.Medium);

		const rid = this.room.roomId;
		const wasOwner = this.isOwner;
		const uid = this.myUid;
		const seatSnapshot = this.mySeat;

		try {
			if (wasOwner) {
				this.intentionallyEnded = true;
				this.teardownAudio();
				this.clearRealtimeListeners();
				await onDisconnect(rtdbRef(rtdb, `party_rooms/${rid}/ownerStatus`))
					.cancel()
					.catch(() => {});

				const currentUser = auth.currentUser;
				if (currentUser) {
					const idToken = await currentUser.getIdToken();
					const res = await apiFetch('/party/end', {
						method: 'POST',
						headers: {
							'Content-Type': 'application/json',
							Authorization: `Bearer ${idToken}`
						},
						body: JSON.stringify({ roomId: rid })
					});
					if (!res.ok) {
						this.intentionallyEnded = false;
						const data = await res.json().catch(() => ({}));
						throw new Error(data.error || 'Could not end room.');
					}
				}
				this.resetRoomState();
			} else {
				this.intentionallyEnded = true;
				this.resetRoomState();
				try {
					const updates: Record<string, unknown> = {
						[`presence/${uid}`]: null
					};
					if (seatSnapshot && seatSnapshot.seatNumber >= 2) {
						updates[`seats/seat_${seatSnapshot.seatNumber}`] = this.buildClearedSeatPayload(
							seatSnapshot,
							seatSnapshot.locked
						);
						updates[`user_seat/${uid}`] = null;
					}
					await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${rid}`), updates);
				} catch {
					// Best effort
				}
			}

			if (redirectHome) {
				await goto('/home', { replace: true });
			}
			return true;
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			this.showToast(err instanceof Error ? err.message : 'Unable to exit room.');
			this.isExiting = false;
			return false;
		}
	}

	async cleanupBeforeLogout() {
		if (!this.room || !this.myUid) {
			this.resetRoomState();
			return;
		}
		if (this.isOwner) {
			await this.exitOrEndRoom(false);
		} else {
			await this.leaveAsGuestOnly();
		}
	}

	resetAfterSignOut() {
		this.joinSeq += 1;
		this.resetRoomState();
	}

	async sendSeatReaction(emojiId: string): Promise<boolean> {
		if (
			!this.room ||
			!this.mySeat ||
			!this.myUid ||
			!this.activeSessionId ||
			this.handlingRemoteEnd ||
			!isValidPartyEmojiId(emojiId)
		) {
			return false;
		}

		const nowMs = Date.now();
		if (nowMs - this.lastReactionSentAt < PARTY_REACTION_COOLDOWN_MS) {
			this.showToast('Wait a moment');
			return false;
		}

		const rid = this.room.roomId;
		const sid = this.activeSessionId;
		const uid = this.myUid;
		const seatKey = `seat_${this.mySeat.seatNumber}`;

		const writeReaction = async () => {
			await rtdbSet(rtdbRef(rtdb, `party_rooms/${rid}/seat_reactions/${seatKey}`), {
				uid,
				emojiId,
				sessionId: sid,
				createdAt: rtdbTimestamp()
			});
		};

		try {
			if (!this.membersMap[uid]) {
				await this.restoreMyPresence(this.isOwner);
			}

			try {
				await writeReaction();
			} catch {
				if (this.handlingRemoteEnd || this.intentionallyEnded || !this.room || !this.mySeat) {
					throw new Error('Cannot send reaction');
				}
				await this.restoreMyPresence(this.isOwner);
				await new Promise((r) => setTimeout(r, 200));
				await writeReaction();
			}

			this.lastReactionSentAt = Date.now();
			tapHaptic(ImpactStyle.Light);
			return true;
		} catch {
			notifyHaptic(NotificationType.Error);
			this.showToast('Could not play emoji');
			return false;
		}
	}

	async sendChat(rawDraft: string): Promise<boolean> {
		if (
			!this.room ||
			!this.myProfileSnap ||
			!this.activeSessionId ||
			this.isSendingChat ||
			this.handlingRemoteEnd
		) {
			return false;
		}

		const cleaned = sanitizePartyChatText(rawDraft);
		if (!cleaned) return false;

		const nowMs = Date.now();
		if (nowMs - this.lastChatSentAt < PARTY_CHAT_COOLDOWN_MS) {
			this.showToast('Slow down a bit');
			return false;
		}

		const rid = this.room.roomId;
		const sid = this.activeSessionId;
		const snap = this.myProfileSnap;

		const writeMessage = async () => {
			const msgRef = rtdbPush(rtdbRef(rtdb, `party_rooms/${rid}/chat`));
			if (!msgRef.key) throw new Error('Unable to create message');

			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${rid}`), {
				[`chat_rate/${snap.uid}`]: rtdbTimestamp(),
				[`chat/${msgRef.key}`]: {
					type: 'text',
					sessionId: sid,
					senderUid: snap.uid,
					senderUserId: snap.userId,
					senderName: snap.username,
					senderRichLevel: Number(snap.richLevel ?? 0),
					text: cleaned,
					createdAt: rtdbTimestamp()
				}
			});
		};

		this.isSendingChat = true;
		try {
			if (!this.membersMap[snap.uid]) {
				await this.restoreMyPresence(this.isOwner);
			}

			try {
				await writeMessage();
			} catch {
				// Auto-heal presence & retry once on transient socket/presence drop
				if (this.handlingRemoteEnd || this.intentionallyEnded || !this.room) {
					throw new Error('Room ended');
				}
				await this.restoreMyPresence(this.isOwner);
				await new Promise((r) => setTimeout(r, 200));
				await writeMessage();
			}

			this.lastChatSentAt = Date.now();
			tapHaptic(ImpactStyle.Light);
			return true;
		} catch {
			notifyHaptic(NotificationType.Error);
			this.showToast('Message failed to send');
			return false;
		} finally {
			this.isSendingChat = false;
		}
	}

	async seatMyselfOnOwnerSlot() {
		if (!this.room || !this.myProfileSnap || !this.isOwner) return;
		this.seatBusy = true;
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${this.room.roomId}`), {
				'seats/seat_1': this.buildSeatOccupantPayload(1, this.myProfileSnap, true),
				[`user_seat/${this.myProfileSnap.uid}`]: 'seat_1'
			});
		} catch {
			this.showToast('Could not occupy host seat');
		} finally {
			this.seatBusy = false;
		}
	}

	async guestTakeOrSwitchSeat(targetSeat: PartySeatState) {
		if (!this.room || !this.myProfileSnap || this.isOwner) return;
		this.seatBusy = true;

		if (!this.membersMap[this.myProfileSnap.uid]) {
			await this.restoreMyPresence(false);
		}

		const targetKey = `seat_${targetSeat.seatNumber}`;
		const oldSeat = this.mySeat;
		const updates: Record<string, unknown> = {
			[`seats/${targetKey}`]: this.buildSeatOccupantPayload(
				targetSeat.seatNumber,
				this.myProfileSnap,
				false
			),
			[`user_seat/${this.myProfileSnap.uid}`]: targetKey
		};
		if (oldSeat && oldSeat.seatNumber !== targetSeat.seatNumber) {
			updates[`seats/seat_${oldSeat.seatNumber}`] = this.buildClearedSeatPayload(
				oldSeat,
				oldSeat.locked
			);
		}

		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${this.room.roomId}`), updates);
			await rtdbUpdate(
				rtdbRef(rtdb, `party_rooms/${this.room.roomId}/presence/${this.myProfileSnap.uid}`),
				{ role: 'speaker' }
			);
			notifyHaptic(NotificationType.Success);
		} catch {
			notifyHaptic(NotificationType.Error);
			this.showToast('Could not take this seat');
		} finally {
			this.seatBusy = false;
		}
	}

	async leaveSelfSeat() {
		if (!this.room || !this.myUid || !this.mySeat || this.isOwner || this.seatBusy) return;
		this.seatBusy = true;
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${this.room.roomId}`), {
				[`seats/seat_${this.mySeat.seatNumber}`]: this.buildClearedSeatPayload(
					this.mySeat,
					this.mySeat.locked
				),
				[`user_seat/${this.myUid}`]: null,
				[`presence/${this.myUid}/role`]: 'audience'
			});
			this.showToast('Moved to audience');
		} catch {
			this.showToast('Failed to leave seat');
		} finally {
			this.seatBusy = false;
		}
	}

	async toggleSelfMic() {
		if (!this.room || !this.mySeat) {
			this.showToast('Take a seat to speak');
			return;
		}
		if (!this.isOwner && this.mySeat.mutedByOwner) {
			notifyHaptic(NotificationType.Warning);
			this.showToast('Muted by room owner');
			return;
		}
		tapHaptic(ImpactStyle.Light);
		try {
			await rtdbSet(
				rtdbRef(rtdb, `party_rooms/${this.room.roomId}/seats/seat_${this.mySeat.seatNumber}/muted`),
				!this.mySeat.muted
			);
		} catch {
			this.showToast('Could not update mic');
		}
	}

	toggleSpeaker() {
		this.speakerMuted = !this.speakerMuted;
		this.audioController?.setSpeakerMuted(this.speakerMuted);
		tapHaptic(ImpactStyle.Light);
		this.showToast(this.speakerMuted ? 'Voice muted (gift sounds ON)' : 'Speaker ON');
	}

	resumeBlockedAudio() {
		void this.audioController?.resumeBlockedAudio();
	}

	async ownerMuteGuest(seatNumber: number, mute: boolean) {
		if (!this.room || !this.isOwner) return;
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${this.room.roomId}/seats/seat_${seatNumber}`), {
				muted: mute,
				mutedByOwner: mute
			});
			this.showToast(mute ? 'Guest muted' : 'Guest unmuted');
		} catch {
			this.showToast('Action failed');
		}
	}

	async ownerKickGuest(seatNumber: number, lockAfter: boolean) {
		if (!this.room || !this.isOwner) return;
		const seat = this.rawSeatsMap[`seat_${seatNumber}`];
		if (!seat || !seat.uid) return;
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${this.room.roomId}`), {
				[`seats/seat_${seatNumber}`]: this.buildClearedSeatPayload(
					seat,
					lockAfter ? true : seat.locked
				),
				[`user_seat/${seat.uid}`]: null
			});
			this.showToast(lockAfter ? `Seat ${seatNumber} cleared & locked` : 'Removed from seat');
		} catch {
			this.showToast('Action failed');
		}
	}

	async ownerToggleLockSeat(seatNumber: number, locked: boolean) {
		if (!this.room || !this.isOwner || seatNumber < 2) return;
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${this.room.roomId}/seats/seat_${seatNumber}`), {
				seatNumber,
				locked,
				giftCount: 0
			});
			this.showToast(locked ? `Seat ${seatNumber} locked` : `Seat ${seatNumber} unlocked`);
		} catch {
			this.showToast('Could not update seat');
		}
	}

	async ownerMuteAllGuests() {
		if (!this.room || !this.isOwner) return;
		const updates: Record<string, unknown> = {};
		for (let i = 2; i <= this.seatLayout; i++) {
			const seat = this.rawSeatsMap[`seat_${i}`];
			if (seat?.uid) {
				updates[`seats/seat_${i}/muted`] = true;
				updates[`seats/seat_${i}/mutedByOwner`] = true;
			}
		}
		if (Object.keys(updates).length === 0) {
			this.showToast('No seated guests to mute');
			return;
		}
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${this.room.roomId}`), updates);
			this.showToast('All guests muted');
		} catch {
			this.showToast('Could not mute guests');
		}
	}

	async ownerLockAllEmpty(lock: boolean) {
		if (!this.room || !this.isOwner) return;
		const updates: Record<string, unknown> = {};
		for (let i = 2; i <= this.seatLayout; i++) {
			const seat = this.rawSeatsMap[`seat_${i}`] ?? createEmptySeatState(i);
			if (!seat.uid && seat.locked !== lock) {
				updates[`seats/seat_${i}/seatNumber`] = i;
				updates[`seats/seat_${i}/locked`] = lock;
				updates[`seats/seat_${i}/giftCount`] = 0;
			}
		}
		if (Object.keys(updates).length === 0) {
			this.showToast(lock ? 'No open seats to lock' : 'All seats already unlocked');
			return;
		}
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${this.room.roomId}`), updates);
			this.showToast(lock ? 'Empty seats locked' : 'Empty seats unlocked');
		} catch {
			this.showToast('Could not update seats');
		}
	}

	async followOwnerQuick() {
		if (!this.room || this.isOwner || this.isFollowingOwner || this.isFollowingOwnerBusy) return;
		const currentUser = auth.currentUser;
		if (!currentUser) return;

		this.isFollowingOwnerBusy = true;
		tapHaptic(ImpactStyle.Light);
		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch(`/users/${encodeURIComponent(this.room.ownerUid)}/follow`, {
				method: 'POST',
				headers: { Authorization: `Bearer ${idToken}` }
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Could not follow host.');
			}
			this.isFollowingOwner = Boolean(data.isFollowing);
			notifyHaptic(NotificationType.Success);
			this.showToast(`Following ${this.room.ownerUsername}`);
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			this.showToast(err instanceof Error ? err.message : 'Follow failed.');
		} finally {
			this.isFollowingOwnerBusy = false;
		}
	}

	setOwnerFollowState(following: boolean) {
		this.isFollowingOwner = following;
		this.ownerFollowLoaded = true;
	}
}

export const partySession = new PartySessionStore();
