<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { apiFetch } from '#lib/apiConfig';
	import { logoutUser } from '#lib/auth';
	import { auth, db, rtdb } from '#lib/firebase';
	import ChatArea from '#lib/components/party/ChatArea.svelte';
	import PartyBottomNav from '#lib/components/party/PartyBottomNav.svelte';
	import PartyHeader from '#lib/components/party/PartyHeader.svelte';
	import PartySheets from '#lib/components/party/PartySheets.svelte';
	import SeatsArea from '#lib/components/party/SeatsArea.svelte';
	import { Button } from '#lib/components/ui/button';
	import { PartyAudioController } from '#lib/partyAudio';
	import {
		PARTY_CHAT_COOLDOWN_MS,
		PARTY_HEARTBEAT_INTERVAL_MS,
		PARTY_MAX_CHAT_LENGTH,
		PARTY_OWNER_GRACE_MS,
		consumePendingPartyHandoff,
		createEmptySeatState,
		parsePartyChatMessage,
		parsePartyPresence,
		parsePartyRoom,
		parsePartySeat,
		sanitizePartyChatText,
		type PartyChatMessage,
		type PartyMiniTarget,
		type PartyOwnerStatus,
		type PartyPresenceState,
		type PartyProfileSnapshot,
		type PartyRoom,
		type PartySeatState,
		type PartyZegoCredentials
	} from '#lib/party';
	import { onAuthStateChanged } from 'firebase/auth';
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
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import { Volume2, WifiOff } from '@lucide/svelte';

	const MAX_VISIBLE_CHAT = 120;

	let roomId = $derived((page.params.roomId ?? '').trim());

	let isLoading = $state(true);
	let loadError = $state('');

	let room = $state<PartyRoom | null>(null);
	let myUid = $state('');
	let myProfileSnap = $state<PartyProfileSnapshot | null>(null);
	let activeSessionId = $state('');
	let serverOffsetMs = 0;

	let seatLayout = $state<6 | 9>(6);
	let rawSeatsMap = $state<Record<string, PartySeatState>>({});
	let membersMap = $state<Record<string, PartyPresenceState>>({});
	let ownerStatus = $state<PartyOwnerStatus | null>(null);
	let ownerOfflineRemSec = $state(0);

	// Ephemeral live chat (clears on re-entry / leave)
	let chatMessages = $state<PartyChatMessage[]>([]);
	let chatDraft = $state('');
	let isSendingChat = $state(false);
	let lastChatSentAt = 0;
	let showEmojiPicker = $state(false);

	// Real ZegoCloud audio state
	let speakerMuted = $state(false);
	let audioState = $state<'connecting' | 'connected' | 'disconnected'>('connecting');
	let audioBlocked = $state(false);
	let speakingLevels = $state<Record<string, number>>({});
	let audioController: PartyAudioController | null = null;

	// UI state
	let seatBusy = $state(false);
	let isExiting = $state(false);
	let ownerFollowLoaded = $state(false);
	let isFollowingOwner = $state(false);
	let isFollowingOwnerBusy = $state(false);
	let toastMsg = $state('');

	// Sheets & dialogs
	let showMembers = $state(false);
	let showExitConfirm = $state(false);
	let showMenu = $state(false);
	let showGift = $state(false);
	let showSelfSeat = $state(false);
	let miniTarget = $state<PartyMiniTarget | null>(null);

	// Cleanup trackers
	let rtdbUnsubs: RtdbUnsubscribe[] = [];
	let fsRoomUnsub: FirestoreUnsubscribe | null = null;
	let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
	let graceTimer: ReturnType<typeof setInterval> | null = null;
	let guestCheckTimer: ReturnType<typeof setInterval> | null = null;
	let verifyCloseRetryTimer: ReturnType<typeof setTimeout> | null = null;
	let toastTimer: ReturnType<typeof setTimeout> | null = null;
	let seenChatIds = new Set<string>();
	let verifyCloseInFlight = false;
	let intentionallyEnded = false;
	let redirectingHome = false;
	let mounted = true;
	let previousMySeatKey = '';

	let isOwner = $derived(Boolean(room && myUid && room.ownerUid === myUid));

	let orderedSeats = $derived.by(() => {
		const list: PartySeatState[] = [];
		for (let i = 1; i <= seatLayout; i++) {
			const key = `seat_${i}`;
			list.push(rawSeatsMap[key] ?? createEmptySeatState(i));
		}
		return list;
	});

	let mySeat = $derived(orderedSeats.find((s) => s.uid === myUid) ?? null);
	let isLocalSpeaking = $derived(
		Boolean(mySeat && !mySeat.muted && !mySeat.mutedByOwner && (speakingLevels[myUid] ?? 0) >= 3)
	);
	let membersList = $derived(Object.values(membersMap));
	let totalOnlineCount = $derived(Math.max(membersList.length, room ? 1 : 0));

	// Keep real ZegoCloud mic publish/mute synced with mySeat state
	$effect(() => {
		const shouldPublish = Boolean(mySeat) && audioState === 'connected';
		const muted = !mySeat || mySeat.muted || mySeat.mutedByOwner;
		if (audioController && audioState === 'connected') {
			void audioController.syncSeatedMicState(shouldPublish, muted);
		}
	});

	function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {});
	}

	function showToast(msg: string) {
		if (toastTimer) clearTimeout(toastTimer);
		toastMsg = msg;
		toastTimer = setTimeout(() => {
			if (toastMsg === msg) toastMsg = '';
		}, 2400);
	}

	function teardownAudio() {
		if (audioController) {
			audioController.destroy();
			audioController = null;
		}
		audioState = 'disconnected';
		audioBlocked = false;
		speakingLevels = {};
	}

	function clearRealtimeListeners() {
		for (const unsub of rtdbUnsubs) {
			try {
				unsub();
			} catch {
				// Ignore
			}
		}
		rtdbUnsubs = [];
		if (fsRoomUnsub) {
			try {
				fsRoomUnsub();
			} catch {
				// Ignore
			}
			fsRoomUnsub = null;
		}
		if (heartbeatTimer) {
			clearInterval(heartbeatTimer);
			heartbeatTimer = null;
		}
		if (graceTimer) {
			clearInterval(graceTimer);
			graceTimer = null;
		}
		if (guestCheckTimer) {
			clearInterval(guestCheckTimer);
			guestCheckTimer = null;
		}
		if (verifyCloseRetryTimer) {
			clearTimeout(verifyCloseRetryTimer);
			verifyCloseRetryTimer = null;
		}
		verifyCloseInFlight = false;
	}

	// Instant redirect to /home (Popular tab) whenever host closes the room
	function redirectRoomEndedToHome() {
		if (redirectingHome) return;
		redirectingHome = true;
		intentionallyEnded = true;
		const wasGuest = !isOwner;
		teardownAudio();
		clearRealtimeListeners();
		chatMessages = [];
		seenChatIds.clear();
		showEmojiPicker = false;
		showMembers = false;
		showExitConfirm = false;
		showMenu = false;
		showGift = false;
		showSelfSeat = false;
		miniTarget = null;
		void goto(wasGuest ? '/home?ended=1' : '/home', { replace: true });
	}

	function pushChatLocal(msg: PartyChatMessage) {
		if (seenChatIds.has(msg.id)) return;
		seenChatIds.add(msg.id);
		const next = [...chatMessages, msg];
		chatMessages = next.length > MAX_VISIBLE_CHAT ? next.slice(-MAX_VISIBLE_CHAT) : next;
	}

	function buildPresencePayload(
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

	function buildSeatOccupantPayload(
		seatNumber: number,
		snap: PartyProfileSnapshot,
		existingGiftCount: number,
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
			giftCount: existingGiftCount,
			joinedAt: rtdbTimestamp()
		};
	}

	function buildClearedSeatPayload(seat: PartySeatState, lockState: boolean): Record<string, unknown> {
		return {
			seatNumber: seat.seatNumber,
			locked: lockState,
			giftCount: Number(seat.giftCount ?? 0)
		};
	}

	async function fetchFreshZegoToken(targetRoomId: string): Promise<string | null> {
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

	async function initZegoVoice(creds: PartyZegoCredentials, username: string) {
		teardownAudio();
		const controller = new PartyAudioController({
			onSpeakingChange: (levels) => {
				speakingLevels = levels;
			},
			onConnectionChange: (state) => {
				audioState = state;
			},
			onAudioBlockedChange: (blocked) => {
				audioBlocked = blocked;
			},
			onTokenWillExpire: () => fetchFreshZegoToken(creds.roomId),
			onError: (msg) => showToast(msg)
		});
		controller.setSpeakerMuted(speakerMuted);
		audioController = controller;

		try {
			await controller.connect(creds, username);
		} catch {
			if (!redirectingHome) {
				audioState = 'disconnected';
				showToast('Voice connection failed. Tap menu → Refresh.');
			}
		}
	}

	async function loadOwnerFollowStatus(ownerUserId: string) {
		ownerFollowLoaded = false;
		const currentUser = auth.currentUser;
		if (!currentUser || !ownerUserId) return;
		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch(`/users/profile/${encodeURIComponent(ownerUserId)}`, {
				headers: { Authorization: `Bearer ${idToken}` }
			});
			const data = await res.json().catch(() => ({}));
			if (res.ok && data?.profile) {
				isFollowingOwner = Boolean(data.profile.isFollowing);
			}
		} catch {
			// Leave hidden
		} finally {
			ownerFollowLoaded = true;
		}
	}

	async function handleFollowOwnerQuick() {
		if (!room || isOwner || isFollowingOwner || isFollowingOwnerBusy) return;
		const currentUser = auth.currentUser;
		if (!currentUser) return;

		isFollowingOwnerBusy = true;
		tapHaptic(ImpactStyle.Light);
		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch(`/users/${encodeURIComponent(room.ownerUid)}/follow`, {
				method: 'POST',
				headers: { Authorization: `Bearer ${idToken}` }
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Could not follow host.');
			}
			isFollowingOwner = Boolean(data.isFollowing);
			notifyHaptic(NotificationType.Success);
			showToast(`Following ${room.ownerUsername}`);
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			showToast(err instanceof Error ? err.message : 'Follow failed.');
		} finally {
			isFollowingOwnerBusy = false;
		}
	}

	async function sendHeartbeat() {
		if (!room || !isOwner || intentionallyEnded || redirectingHome) return;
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
					roomId: room.roomId,
					sessionId: activeSessionId
				})
			});
			if (res.status === 410 || res.status === 409) {
				redirectRoomEndedToHome();
			}
		} catch {
			// Next heartbeat retries
		}
	}

	async function callVerifyOrCloseOnce(targetRoomId: string, sessionId: string) {
		if (verifyCloseInFlight || redirectingHome) return;
		verifyCloseInFlight = true;
		if (verifyCloseRetryTimer) {
			clearTimeout(verifyCloseRetryTimer);
			verifyCloseRetryTimer = null;
		}
		const currentUser = auth.currentUser;
		if (!currentUser) {
			verifyCloseInFlight = false;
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
				redirectRoomEndedToHome();
				return;
			}
			// If server still has remaining grace ms (clock skew), retry automatically right after it expires
			if (res.ok && data && typeof data.remainingMs === 'number' && data.remainingMs > 0) {
				const retryDelay = Math.min(Math.max(data.remainingMs + 500, 1000), 15000);
				verifyCloseRetryTimer = setTimeout(() => {
					verifyCloseRetryTimer = null;
					if (!redirectingHome && activeSessionId === sessionId) {
						void callVerifyOrCloseOnce(targetRoomId, sessionId);
					}
				}, retryDelay);
			}
		} catch {
			// Next watcher tick retries
		} finally {
			verifyCloseInFlight = false;
		}
	}

	function startOwnerGraceWatcher() {
		if (graceTimer) clearInterval(graceTimer);
		graceTimer = setInterval(() => {
			if (!room || isOwner || redirectingHome) {
				ownerOfflineRemSec = 0;
				return;
			}
			const st = ownerStatus;
			if (!st || st.sessionId !== activeSessionId || st.online || !st.offlineAt) {
				ownerOfflineRemSec = 0;
				return;
			}
			const estNow = Date.now() + serverOffsetMs;
			const remMs = PARTY_OWNER_GRACE_MS - (estNow - st.offlineAt);
			if (remMs <= 0) {
				ownerOfflineRemSec = 0;
				void callVerifyOrCloseOnce(room.roomId, activeSessionId);
			} else {
				ownerOfflineRemSec = Math.ceil(remMs / 1000);
			}
		}, 1000);
	}

	async function syncRtdbSession(
		activeRoom: PartyRoom,
		uid: string,
		apiServerTimeMs: number,
		zegoCreds: PartyZegoCredentials
	) {
		const isRoomOwner = activeRoom.ownerUid === uid;

		try {
			const offsetSnap = await Promise.race([
				rtdbGet(rtdbRef(rtdb, '.info/serverTimeOffset')),
				new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))
			]);
			if (offsetSnap && typeof offsetSnap.val() === 'number') {
				serverOffsetMs = offsetSnap.val();
			} else if (apiServerTimeMs > 0) {
				serverOffsetMs = apiServerTimeMs - Date.now();
			}
		} catch {
			if (apiServerTimeMs > 0) {
				serverOffsetMs = apiServerTimeMs - Date.now();
			}
		}

		const profSnap = await rtdbGet(rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/profiles/${uid}`));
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
		myProfileSnap = snapObj;

		let initialRole: 'owner' | 'speaker' | 'audience' = isRoomOwner ? 'owner' : 'audience';
		if (!isRoomOwner) {
			try {
				const curSeatSnap = await rtdbGet(
					rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/user_seat/${uid}`)
				);
				if (curSeatSnap.exists() && typeof curSeatSnap.val() === 'string') {
					initialRole = 'speaker';
				}
			} catch {
				// Default audience
			}
		}

		const myPresenceRef = rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/presence/${uid}`);
		await onDisconnect(myPresenceRef).remove();
		await rtdbSet(myPresenceRef, buildPresencePayload(snapObj, initialRole));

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

		// Ephemeral chat: starts completely clean on every entry
		chatMessages = [];
		seenChatIds.clear();
		pushChatLocal({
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

		const joinServerMs = Date.now() + serverOffsetMs - 200;

		// RTDB meta listener (delivers isActive=false cleanly AND catches permission revokes)
		const metaUnsub = onValue(
			rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/meta`),
			(snap) => {
				if (!snap.exists()) {
					redirectRoomEndedToHome();
					return;
				}
				const m = snap.val() as Record<string, unknown>;
				if (m.isActive !== true) {
					redirectRoomEndedToHome();
					return;
				}
				if (typeof m.sessionId === 'string' && m.sessionId !== activeRoom.sessionId) {
					redirectRoomEndedToHome();
					return;
				}
				const nextLayout: 6 | 9 = Number(m.seatLayout) === 9 ? 9 : 6;
				seatLayout = nextLayout;
				if (room) {
					room = {
						...room,
						ownerUsername:
							typeof m.ownerUsername === 'string' ? m.ownerUsername : room.ownerUsername,
						ownerAvatarUrl:
							typeof m.ownerAvatarUrl === 'string' ? m.ownerAvatarUrl : room.ownerAvatarUrl,
						thumbnailUrl:
							typeof m.thumbnailUrl === 'string' ? m.thumbnailUrl : room.thumbnailUrl,
						seatLayout: nextLayout
					};
				}
			},
			() => {
				redirectRoomEndedToHome();
			}
		);

		// Redundant Firestore listener guarantees instant redirect even if RTDB reconnects
		fsRoomUnsub = onSnapshot(
			doc(db, 'party_rooms', activeRoom.roomId),
			(snap) => {
				if (!snap.exists()) {
					redirectRoomEndedToHome();
					return;
				}
				const d = snap.data() as Record<string, unknown>;
				if (d.isActive !== true || String(d.sessionId || '') !== activeRoom.sessionId) {
					redirectRoomEndedToHome();
				}
			},
			() => {
				redirectRoomEndedToHome();
			}
		);

		const ownerStatusUnsub = onValue(
			rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/ownerStatus`),
			(snap) => {
				if (!snap.exists()) {
					ownerStatus = null;
					if (!isRoomOwner && !redirectingHome) {
						void callVerifyOrCloseOnce(activeRoom.roomId, activeRoom.sessionId);
					}
					return;
				}
				const v = snap.val() as Record<string, unknown>;
				ownerStatus = {
					online: Boolean(v.online),
					lastSeen: Number(v.lastSeen ?? 0),
					offlineAt: Number(v.offlineAt ?? 0),
					sessionId: String(v.sessionId || '')
				};
			},
			() => {
				redirectRoomEndedToHome();
			}
		);

		const presenceUnsub = onValue(
			rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/presence`),
			(snap) => {
				const raw = snap.val() as Record<string, unknown> | null;
				if (!raw) {
					membersMap = {};
					return;
				}
				const next: Record<string, PartyPresenceState> = {};
				for (const [k, v] of Object.entries(raw)) {
					const parsed = parsePartyPresence(k, v);
					if (parsed) next[k] = parsed;
				}
				membersMap = next;
			},
			() => {
				redirectRoomEndedToHome();
			}
		);

		const seatsUnsub = onValue(
			rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/seats`),
			(snap) => {
				const raw = snap.val() as Record<string, unknown> | null;
				const next: Record<string, PartySeatState> = {};
				for (let i = 1; i <= 9; i++) {
					const key = `seat_${i}`;
					next[key] = parsePartySeat(i, raw?.[key]);
				}
				rawSeatsMap = next;
			},
			() => {
				redirectRoomEndedToHome();
			}
		);

		const mySeatUnsub = onValue(
			rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/user_seat/${uid}`),
			(snap) => {
				const nextKey = snap.exists() && typeof snap.val() === 'string' ? snap.val() : '';
				if (!isRoomOwner && previousMySeatKey && !nextKey) {
					void rtdbUpdate(myPresenceRef, { role: 'audience' }).catch(() => {});
				}
				previousMySeatKey = nextKey;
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
				pushChatLocal(msg);
			},
			() => {}
		);

		rtdbUnsubs.push(metaUnsub, ownerStatusUnsub, presenceUnsub, seatsUnsub, mySeatUnsub, chatUnsub);

		if (isRoomOwner) {
			heartbeatTimer = setInterval(() => {
				void sendHeartbeat();
			}, PARTY_HEARTBEAT_INTERVAL_MS);
		} else {
			startOwnerGraceWatcher();
			void loadOwnerFollowStatus(activeRoom.ownerUserId);
			guestCheckTimer = setInterval(() => {
				if (redirectingHome || !room) return;
				void (async () => {
					try {
						const metaSnap = await rtdbGet(rtdbRef(rtdb, `party_rooms/${activeRoom.roomId}/meta`));
						if (!metaSnap.exists()) {
							redirectRoomEndedToHome();
							return;
						}
						const mv = metaSnap.val() as Record<string, unknown>;
						if (mv.isActive !== true || String(mv.sessionId || '') !== activeRoom.sessionId) {
							redirectRoomEndedToHome();
						}
					} catch {
						void callVerifyOrCloseOnce(activeRoom.roomId, activeRoom.sessionId);
					}
				})();
			}, 12_000);
		}

		// Connect real ZegoCloud WebRTC audio room
		void initZegoVoice(zegoCreds, snapObj.username);
	}

	async function enterRoom() {
		teardownAudio();
		clearRealtimeListeners();
		isLoading = true;
		loadError = '';
		intentionallyEnded = false;
		redirectingHome = false;

		const firebaseUser = auth.currentUser;
		if (!firebaseUser) {
			await goto('/login', { replace: true });
			return;
		}
		if (!/^\d{9}$/.test(roomId)) {
			await goto('/home', { replace: true });
			return;
		}

		myUid = firebaseUser.uid;

		try {
			let activeRoom: PartyRoom;
			let zegoCreds: PartyZegoCredentials;
			let apiServerTimeMs = 0;

			const handoff = consumePendingPartyHandoff(roomId);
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
					body: JSON.stringify({ roomId })
				});
				const data = await res.json().catch(() => ({}));

				if (res.status === 401 || (res.status === 403 && data?.code === 'ACCOUNT_SUSPENDED')) {
					await logoutUser();
					await goto('/login', { replace: true });
					return;
				}
				if (res.status === 404 || res.status === 410) {
					await goto('/home', { replace: true });
					return;
				}
				if (!res.ok || !data?.room || !data?.zego) {
					throw new Error(data.error || 'Unable to enter party room.');
				}

				activeRoom = parsePartyRoom(
					String(data.room.roomId || roomId),
					data.room as Record<string, unknown>
				);
				zegoCreds = data.zego as PartyZegoCredentials;
				apiServerTimeMs = Number(data.serverTimeMs || Date.now());
			}

			room = activeRoom;
			seatLayout = activeRoom.seatLayout;
			activeSessionId = activeRoom.sessionId;

			await syncRtdbSession(activeRoom, firebaseUser.uid, apiServerTimeMs, zegoCreds);
		} catch (err: unknown) {
			loadError = err instanceof Error ? err.message : 'Unable to join party room.';
		} finally {
			if (mounted) isLoading = false;
		}
	}

	async function handleCleanupOnLeave() {
		teardownAudio();
		if (!room || !myUid) {
			clearRealtimeListeners();
			return;
		}
		const rid = room.roomId;
		const sid = activeSessionId;
		const wasOwner = room.ownerUid === myUid;
		const seatSnapshot = mySeat;
		clearRealtimeListeners();

		if (intentionallyEnded) return;

		try {
			if (wasOwner) {
				await rtdbSet(rtdbRef(rtdb, `party_rooms/${rid}/ownerStatus`), {
					online: false,
					lastSeen: rtdbTimestamp(),
					offlineAt: rtdbTimestamp(),
					sessionId: sid
				});
			} else {
				const updates: Record<string, unknown> = {
					[`presence/${myUid}`]: null
				};
				if (seatSnapshot && seatSnapshot.seatNumber >= 2) {
					updates[`seats/seat_${seatSnapshot.seatNumber}`] = buildClearedSeatPayload(
						seatSnapshot,
						seatSnapshot.locked
					);
					updates[`user_seat/${myUid}`] = null;
				}
				await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${rid}`), updates);
			}
		} catch {
			// Best effort; onDisconnect covers hard network drops
		}
	}

	onMount(() => {
		const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
			unsubAuth();
			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}
			await enterRoom();
		});

		const resumeOnGesture = () => {
			if (audioBlocked && audioController) {
				void audioController.resumeBlockedAudio();
			}
		};
		const handleVisibilityOrOnline = () => {
			if (document.visibilityState === 'visible' && room && !isOwner && !redirectingHome) {
				void callVerifyOrCloseOnce(room.roomId, activeSessionId);
			}
		};
		window.addEventListener('pointerdown', resumeOnGesture, { passive: true });
		document.addEventListener('visibilitychange', handleVisibilityOrOnline);
		window.addEventListener('online', handleVisibilityOrOnline);

		return () => {
			mounted = false;
			unsubAuth();
			window.removeEventListener('pointerdown', resumeOnGesture);
			document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
			window.removeEventListener('online', handleVisibilityOrOnline);
			void handleCleanupOnLeave();
			if (toastTimer) clearTimeout(toastTimer);
		};
	});

	async function handleSendChat() {
		if (!room || !myProfileSnap || !activeSessionId || isSendingChat || redirectingHome) return;

		const cleaned = sanitizePartyChatText(chatDraft);
		if (!cleaned) return;

		const nowMs = Date.now();
		if (nowMs - lastChatSentAt < PARTY_CHAT_COOLDOWN_MS) {
			showToast('Slow down a bit');
			return;
		}

		isSendingChat = true;
		showEmojiPicker = false;
		const previousDraft = chatDraft;
		chatDraft = '';

		try {
			const msgRef = rtdbPush(rtdbRef(rtdb, `party_rooms/${room.roomId}/chat`));
			if (!msgRef.key) throw new Error('Unable to create message');

			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${room.roomId}`), {
				[`chat_rate/${myProfileSnap.uid}`]: rtdbTimestamp(),
				[`chat/${msgRef.key}`]: {
					type: 'text',
					sessionId: activeSessionId,
					senderUid: myProfileSnap.uid,
					senderUserId: myProfileSnap.userId,
					senderName: myProfileSnap.username,
					senderRichLevel: Number(myProfileSnap.richLevel ?? 0),
					text: cleaned,
					createdAt: rtdbTimestamp()
				}
			});
			lastChatSentAt = Date.now();
			tapHaptic(ImpactStyle.Light);
		} catch {
			chatDraft = previousDraft;
			notifyHaptic(NotificationType.Error);
			showToast('Message failed to send');
		} finally {
			isSendingChat = false;
		}
	}

	async function handleSeatTap(seat: PartySeatState) {
		if (!room || !myProfileSnap || seatBusy || redirectingHome) return;
		tapHaptic(ImpactStyle.Light);

		if (seat.uid) {
			if (seat.uid === myUid && !isOwner) {
				showSelfSeat = true;
				return;
			}
			miniTarget = {
				uid: seat.uid,
				userId: seat.userId,
				username: seat.username,
				avatarUrl: seat.avatarUrl,
				gender: seat.gender,
				richLevel: seat.richLevel,
				charmLevel: seat.charmLevel,
				isOwner: seat.isOwner || seat.uid === room.ownerUid,
				seatNumber: seat.seatNumber
			};
			return;
		}

		if (seat.seatNumber === 1) {
			if (isOwner) {
				await handleSeatMyselfOnOwnerSlot();
			}
			return;
		}

		if (isOwner) {
			await handleOwnerToggleLockSeat(seat.seatNumber, !seat.locked);
			return;
		}

		if (seat.locked) {
			showToast('This seat is locked by the host');
			return;
		}

		await handleGuestTakeOrSwitchSeat(seat);
	}

	async function handleSeatMyselfOnOwnerSlot() {
		if (!room || !myProfileSnap || !isOwner) return;
		seatBusy = true;
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${room.roomId}`), {
				'seats/seat_1': buildSeatOccupantPayload(
					1,
					myProfileSnap,
					Number(rawSeatsMap['seat_1']?.giftCount ?? 0),
					true
				),
				[`user_seat/${myProfileSnap.uid}`]: 'seat_1'
			});
		} catch {
			showToast('Could not occupy host seat');
		} finally {
			seatBusy = false;
		}
	}

	async function handleGuestTakeOrSwitchSeat(targetSeat: PartySeatState) {
		if (!room || !myProfileSnap || isOwner) return;
		seatBusy = true;
		const targetKey = `seat_${targetSeat.seatNumber}`;
		const oldSeat = mySeat;
		const updates: Record<string, unknown> = {
			[`seats/${targetKey}`]: buildSeatOccupantPayload(
				targetSeat.seatNumber,
				myProfileSnap,
				Number(targetSeat.giftCount ?? 0),
				false
			),
			[`user_seat/${myProfileSnap.uid}`]: targetKey
		};
		if (oldSeat && oldSeat.seatNumber !== targetSeat.seatNumber) {
			updates[`seats/seat_${oldSeat.seatNumber}`] = buildClearedSeatPayload(
				oldSeat,
				oldSeat.locked
			);
		}

		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${room.roomId}`), updates);
			await rtdbUpdate(
				rtdbRef(rtdb, `party_rooms/${room.roomId}/presence/${myProfileSnap.uid}`),
				{ role: 'speaker' }
			);
			notifyHaptic(NotificationType.Success);
		} catch {
			notifyHaptic(NotificationType.Error);
			showToast('Could not take this seat');
		} finally {
			seatBusy = false;
		}
	}

	async function handleLeaveSelfSeat() {
		if (!room || !myUid || !mySeat || isOwner || seatBusy) return;
		seatBusy = true;
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${room.roomId}`), {
				[`seats/seat_${mySeat.seatNumber}`]: buildClearedSeatPayload(mySeat, mySeat.locked),
				[`user_seat/${myUid}`]: null,
				[`presence/${myUid}/role`]: 'audience'
			});
			showToast('Moved to audience');
		} catch {
			showToast('Failed to leave seat');
		} finally {
			seatBusy = false;
		}
	}

	async function handleToggleSelfMic() {
		if (!room || !mySeat) {
			showToast('Take a seat to speak');
			return;
		}
		if (!isOwner && mySeat.mutedByOwner) {
			notifyHaptic(NotificationType.Warning);
			showToast('Muted by room owner');
			return;
		}
		tapHaptic(ImpactStyle.Light);
		try {
			await rtdbSet(
				rtdbRef(rtdb, `party_rooms/${room.roomId}/seats/seat_${mySeat.seatNumber}/muted`),
				!mySeat.muted
			);
		} catch {
			showToast('Could not update mic');
		}
	}

	function handleToggleSpeaker() {
		speakerMuted = !speakerMuted;
		audioController?.setSpeakerMuted(speakerMuted);
		tapHaptic(ImpactStyle.Light);
		showToast(speakerMuted ? 'Voice muted (gift sounds ON)' : 'Speaker ON');
	}

	async function handleOwnerMuteGuest(seatNumber: number, mute: boolean) {
		if (!room || !isOwner) return;
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${room.roomId}/seats/seat_${seatNumber}`), {
				muted: mute,
				mutedByOwner: mute
			});
			showToast(mute ? 'Guest muted' : 'Guest unmuted');
		} catch {
			showToast('Action failed');
		}
	}

	async function handleOwnerKickGuest(seatNumber: number, lockAfter: boolean) {
		if (!room || !isOwner) return;
		const seat = rawSeatsMap[`seat_${seatNumber}`];
		if (!seat || !seat.uid) return;
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${room.roomId}`), {
				[`seats/seat_${seatNumber}`]: buildClearedSeatPayload(seat, lockAfter ? true : seat.locked),
				[`user_seat/${seat.uid}`]: null
			});
			showToast(lockAfter ? `Seat ${seatNumber} cleared & locked` : 'Removed from seat');
		} catch {
			showToast('Action failed');
		}
	}

	async function handleOwnerToggleLockSeat(seatNumber: number, locked: boolean) {
		if (!room || !isOwner || seatNumber < 2) return;
		const seat = rawSeatsMap[`seat_${seatNumber}`] ?? createEmptySeatState(seatNumber);
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${room.roomId}/seats/seat_${seatNumber}`), {
				seatNumber,
				locked,
				giftCount: Number(seat.giftCount ?? 0)
			});
			showToast(locked ? `Seat ${seatNumber} locked` : `Seat ${seatNumber} unlocked`);
		} catch {
			showToast('Could not update seat');
		}
	}

	async function handleOwnerMuteAllGuests() {
		if (!room || !isOwner) return;
		const updates: Record<string, unknown> = {};
		for (let i = 2; i <= seatLayout; i++) {
			const seat = rawSeatsMap[`seat_${i}`];
			if (seat?.uid) {
				updates[`seats/seat_${i}/muted`] = true;
				updates[`seats/seat_${i}/mutedByOwner`] = true;
			}
		}
		if (Object.keys(updates).length === 0) {
			showToast('No seated guests to mute');
			return;
		}
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${room.roomId}`), updates);
			showToast('All guests muted');
		} catch {
			showToast('Could not mute guests');
		}
	}

	async function handleOwnerLockAllEmpty(lock: boolean) {
		if (!room || !isOwner) return;
		const updates: Record<string, unknown> = {};
		for (let i = 2; i <= seatLayout; i++) {
			const seat = rawSeatsMap[`seat_${i}`] ?? createEmptySeatState(i);
			if (!seat.uid && seat.locked !== lock) {
				updates[`seats/seat_${i}/seatNumber`] = i;
				updates[`seats/seat_${i}/locked`] = lock;
				updates[`seats/seat_${i}/giftCount`] = Number(seat.giftCount ?? 0);
			}
		}
		if (Object.keys(updates).length === 0) {
			showToast(lock ? 'No open seats to lock' : 'All seats already unlocked');
			return;
		}
		try {
			await rtdbUpdate(rtdbRef(rtdb, `party_rooms/${room.roomId}`), updates);
			showToast(lock ? 'Empty seats locked' : 'Empty seats unlocked');
		} catch {
			showToast('Could not update seats');
		}
	}

	async function handleConfirmExit() {
		if (isExiting) return;
		isExiting = true;
		tapHaptic(ImpactStyle.Medium);

		try {
			if (isOwner && room) {
				intentionallyEnded = true;
				teardownAudio();
				clearRealtimeListeners();
				await onDisconnect(rtdbRef(rtdb, `party_rooms/${room.roomId}/ownerStatus`))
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
						body: JSON.stringify({ roomId: room.roomId })
					});
					if (!res.ok) {
						intentionallyEnded = false;
						const data = await res.json().catch(() => ({}));
						throw new Error(data.error || 'Could not end room.');
					}
				}
			} else {
				await handleCleanupOnLeave();
			}

			showExitConfirm = false;
			chatMessages = [];
			seenChatIds.clear();
			await goto('/home', { replace: true });
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			showToast(err instanceof Error ? err.message : 'Unable to exit room.');
			isExiting = false;
		}
	}

	function handleMention(username: string) {
		const prefix = chatDraft && !chatDraft.endsWith(' ') ? ' ' : '';
		chatDraft = `${chatDraft}${prefix}@${username} `.slice(0, PARTY_MAX_CHAT_LENGTH);
	}
</script>

{#if isLoading}
	<!-- Strictly Dark Stage Skeleton -->
	<div
		class="flex h-dvh w-full flex-col justify-between bg-[radial-gradient(circle_at_50%_14%,#3a0d54_0%,#190524_48%,#09020f_100%)] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-white"
	>
		<div class="mx-auto flex w-full max-w-[480px] items-center justify-between">
			<div class="h-11 w-44 animate-pulse rounded-full bg-white/10"></div>
			<div class="flex items-center gap-2">
				<div class="h-9 w-14 animate-pulse rounded-full bg-white/10"></div>
				<div class="h-9 w-9 animate-pulse rounded-full bg-white/10"></div>
			</div>
		</div>

		<div class="mx-auto grid w-full max-w-[480px] grid-cols-3 gap-4 px-4">
			{#each Array.from({ length: 6 }) as _, i (i)}
				<div class="flex flex-col items-center gap-2">
					<div class="h-16 w-16 animate-pulse rounded-full bg-purple-400/15"></div>
					<div class="h-3 w-12 animate-pulse rounded-full bg-white/10"></div>
				</div>
			{/each}
		</div>

		<div class="mx-auto h-11 w-full max-w-[480px] animate-pulse rounded-full bg-white/10"></div>
	</div>
{:else if loadError && !room}
	<div
		class="flex h-dvh w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_14%,#3a0d54_0%,#190524_48%,#09020f_100%)] px-6 text-center text-white select-none"
	>
		<div
			class="w-full max-w-xs rounded-[28px] border border-purple-300/20 bg-[#1a0726]/92 p-7 shadow-2xl backdrop-blur-xl"
		>
			<div
				class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-fuchsia-500/20 text-fuchsia-300"
			>
				<WifiOff class="h-7 w-7" />
			</div>
			<h2 class="mt-4 text-base font-extrabold text-white">Connection Issue</h2>
			<p class="mt-1.5 text-xs leading-relaxed text-purple-200/70">{loadError}</p>
			<div class="mt-5 flex flex-col gap-2">
				<Button
					type="button"
					onclick={enterRoom}
					class="h-11 w-full rounded-2xl bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#ff2e93] text-xs font-extrabold tracking-wider text-white uppercase"
				>
					Retry
				</Button>
				<Button
					type="button"
					variant="outline"
					onclick={() => goto('/home', { replace: true })}
					class="h-11 w-full rounded-2xl border-white/15 !bg-white/10 text-xs font-bold !text-white"
				>
					Back to Home
				</Button>
			</div>
		</div>
	</div>
{:else if room}
	<div
		class="relative flex h-dvh w-full flex-col overflow-hidden bg-[radial-gradient(circle_at_50%_12%,#3c0e57_0%,#190524_48%,#08020e_100%)] text-white select-none"
	>
		<!-- Ambient Stage Lighting -->
		<div
			class="pointer-events-none absolute -top-10 left-1/2 h-72 w-80 -translate-x-1/2 rounded-full bg-purple-600/28 blur-[95px]"
		></div>
		<div
			class="pointer-events-none absolute top-40 right-[-40px] h-52 w-52 rounded-full bg-fuchsia-600/18 blur-[85px]"
		></div>

		<!-- Toast Banner -->
		{#if toastMsg}
			<div
				class="pointer-events-none fixed top-[calc(4.5rem+env(safe-area-inset-top))] left-1/2 z-[95] -translate-x-1/2 rounded-full border border-purple-300/30 bg-[#1c0729]/95 px-4 py-1.5 text-xs font-bold text-white shadow-xl backdrop-blur-xl"
			>
				{toastMsg}
			</div>
		{/if}

		<!-- 1. TOP HEADER -->
		<PartyHeader
			{room}
			{isOwner}
			{ownerFollowLoaded}
			{isFollowingOwner}
			{isFollowingOwnerBusy}
			{totalOnlineCount}
			onOpenOwnerProfile={() => {
				if (!room) return;
				miniTarget = {
					uid: room.ownerUid,
					userId: room.ownerUserId,
					username: room.ownerUsername,
					avatarUrl: room.ownerAvatarUrl,
					gender: room.ownerGender,
					richLevel: room.ownerRichLevel,
					charmLevel: room.ownerCharmLevel,
					isOwner: true,
					seatNumber: 1
				};
			}}
			onQuickFollowOwner={handleFollowOwnerQuick}
			onOpenMembers={() => {
				tapHaptic(ImpactStyle.Light);
				showMembers = true;
			}}
			onOpenExit={() => {
				tapHaptic(ImpactStyle.Light);
				showExitConfirm = true;
			}}
		/>

		<!-- Status Pills (Browser Autoplay Tap-to-Enable / Host Reconnecting) -->
		{#if audioBlocked && !speakerMuted}
			<div class="relative z-20 mx-auto w-full max-w-[480px] px-4 pb-1">
				<button
					type="button"
					onclick={() => void audioController?.resumeBlockedAudio()}
					class="flex w-full items-center justify-center gap-1.5 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/20 px-3 py-1 text-[11px] font-bold text-fuchsia-200 backdrop-blur-md active:scale-95"
				>
					<Volume2 class="h-3.5 w-3.5" />
					<span>Tap to enable live room audio</span>
				</button>
			</div>
		{/if}

		{#if !isOwner && ownerOfflineRemSec > 0}
			<div class="relative z-20 mx-auto w-full max-w-[480px] px-4 pb-1">
				<div
					class="rounded-full border border-amber-400/35 bg-amber-500/18 px-3 py-1 text-center text-[11px] font-bold text-amber-200"
				>
					Host reconnecting... {ownerOfflineRemSec}s
				</div>
			</div>
		{/if}

		<!-- 2. SEATS AREA -->
		<SeatsArea
			{seatLayout}
			seats={orderedSeats}
			{myUid}
			{speakingLevels}
			isBusy={seatBusy}
			onSeatTap={handleSeatTap}
		/>

		<!-- 3. EPHEMERAL LIVE CHAT AREA -->
		<ChatArea messages={chatMessages} />

		<!-- 4. BOTTOM NAVIGATION BAR -->
		<PartyBottomNav
			{mySeat}
			{speakerMuted}
			{isLocalSpeaking}
			bind:chatDraft
			{isSendingChat}
			bind:showEmojiPicker
			onToggleMic={handleToggleSelfMic}
			onToggleSpeaker={handleToggleSpeaker}
			onSendChat={handleSendChat}
			onOpenMenu={() => {
				tapHaptic(ImpactStyle.Light);
				showMenu = true;
			}}
			onOpenGift={() => {
				tapHaptic(ImpactStyle.Light);
				showGift = true;
			}}
		/>

		<!-- 5. SHADCN BOTTOM SHEETS & EXIT CONFIRM DIALOG -->
		<PartySheets
			{room}
			{myUid}
			{isOwner}
			members={membersList}
			seats={orderedSeats}
			{speakerMuted}
			{mySeat}
			bind:showMembers
			bind:showExitConfirm
			bind:showMenu
			bind:showGift
			bind:showSelfSeat
			bind:miniTarget
			{isExiting}
			ownerFollowState={isFollowingOwner}
			onConfirmExit={handleConfirmExit}
			onSelectMember={(member) => {
				miniTarget = {
					uid: member.uid,
					userId: member.userId,
					username: member.username,
					avatarUrl: member.avatarUrl,
					gender: member.gender,
					richLevel: member.richLevel,
					charmLevel: member.charmLevel,
					isOwner: member.uid === room?.ownerUid,
					seatNumber: orderedSeats.find((s) => s.uid === member.uid)?.seatNumber ?? null
				};
			}}
			onMention={handleMention}
			onToggleSpeaker={handleToggleSpeaker}
			onToggleSelfMic={handleToggleSelfMic}
			onLeaveSelfSeat={handleLeaveSelfSeat}
			onOwnerMuteGuest={handleOwnerMuteGuest}
			onOwnerKickGuest={handleOwnerKickGuest}
			onOwnerToggleLockSeat={handleOwnerToggleLockSeat}
			onOwnerMuteAllGuests={handleOwnerMuteAllGuests}
			onOwnerLockAllEmpty={handleOwnerLockAllEmpty}
			onRefreshRoom={enterRoom}
			onOwnerFollowChanged={(following) => {
				isFollowingOwner = following;
				ownerFollowLoaded = true;
			}}
			onToast={showToast}
		/>
	</div>
{/if}
