<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth, rtdb } from '#lib/firebase';
	import { onAuthStateChanged, type User } from 'firebase/auth';
	import {
		ref,
		onValue,
		query,
		limitToLast,
		orderByKey,
		endBefore,
		get,
		set
	} from 'firebase/database';
	import BottomNav from '#lib/components/layout/BottomNav.svelte';
	import AvatarFrame from '#lib/components/profile/AvatarFrame.svelte';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import {
		ArrowLeft,
		Bell,
		Check,
		CheckCheck,
		ChevronRight,
		Clock,
		Send,
		ShieldAlert,
		ShieldCheck,
		Smile,
		X
	} from '@lucide/svelte';

	interface InboxConversation {
		chatId: string;
		peerUid: string;
		peerUserId: string;
		peerUsername: string;
		peerAvatarUrl: string;
		peerGender: string;
		peerRichLevel: number;
		peerCharmLevel: number;
		lastMessage: string;
		lastSenderUid: string;
		lastMessageAt: number;
		unreadCount: number;
	}

	interface ChatMessage {
		id: string;
		chatId: string;
		senderUid: string;
		senderUserId: string;
		receiverUid: string;
		text: string;
		createdAt: number;
		clientMsgId?: string;
		pending?: boolean;
	}

	interface ActivePeer {
		uid: string;
		userId: string;
		username: string;
		avatarUrl: string;
		gender: string;
		richLevel: number;
		charmLevel: number;
	}

	const PAGE_SIZE = 30;

	let currentUser = $state<User | null>(null);
	let isAuthReady = $state(false);
	let isInboxLoading = $state(true);

	let conversations = $state<InboxConversation[]>([]);
	let officialNoticeBanner = $state('');

	// Active 1-to-1 Chat State (?to=<userId>)
	let toParam = $derived((page.url.searchParams.get('to') ?? '').trim());
	let activePeer = $state<ActivePeer | null>(null);
	let isPeerLoading = $state(false);
	let peerError = $state('');

	// Realtime + Infinite Scroll Message Lists
	let olderMessages = $state<ChatMessage[]>([]);
	let liveMessages = $state<ChatMessage[]>([]);
	let pendingMessages = $state<ChatMessage[]>([]);
	let isChatLoading = $state(false);
	let isLoadingMore = $state(false);
	let hasMoreHistory = $state(true);
	let oldestLoadedKey = $state<string | null>(null);

	let draftText = $state('');
	let isSending = $state(false);
	let sendError = $state('');
	let chatScrollEl = $state<HTMLDivElement | null>(null);

	// Emoji Picker State
	let showEmojiPicker = $state(false);
	let emojiPickerHostEl = $state<HTMLDivElement | null>(null);

	// Unread conversations automatically pinned at TOP, then sorted by latest message time
	let sortedConversations = $derived.by(() => {
		return [...conversations].sort((a, b) => {
			const aUnread = (Number(a.unreadCount) || 0) > 0 ? 1 : 0;
			const bUnread = (Number(b.unreadCount) || 0) > 0 ? 1 : 0;
			if (aUnread !== bUnread) return bUnread - aUnread;
			return (b.lastMessageAt || 0) - (a.lastMessageAt || 0);
		});
	});

	// Merge older paginated history + live latest window + optimistic pending bubbles
	let combinedMessages = $derived.by(() => {
		const map = new Map<string, ChatMessage>();

		for (const m of olderMessages) {
			map.set(m.id, m);
		}
		for (const m of liveMessages) {
			map.set(m.id, m);
		}

		const confirmedClientIds = new Set(
			Array.from(map.values())
				.map((m) => m.clientMsgId)
				.filter((id): id is string => Boolean(id))
		);

		const merged = Array.from(map.values());
		for (const p of pendingMessages) {
			if (!p.clientMsgId || !confirmedClientIds.has(p.clientMsgId)) {
				merged.push(p);
			}
		}

		return merged.sort((a, b) => {
			if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
			return a.id.localeCompare(b.id);
		});
	});

	function triggerHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {});
	}

	function getDeterministicChatId(uidA: string, uidB: string): string {
		return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
	}

	function formatRelativeTime(ts: number): string {
		if (!ts) return '';
		const now = Date.now();
		const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
		if (diffSec < 60) return 'Now';
		const diffMin = Math.floor(diffSec / 60);
		if (diffMin < 60) return `${diffMin}m`;
		const diffHr = Math.floor(diffMin / 60);
		if (diffHr < 24) return `${diffHr}h`;
		const date = new Date(ts);
		const diffDays = Math.floor(diffHr / 24);
		if (diffDays === 1) return 'Yesterday';
		if (diffDays < 7) {
			return date.toLocaleDateString('en-IN', { weekday: 'short' });
		}
		return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
	}

	function formatBubbleTime(ts: number): string {
		if (!ts) return '';
		return new Date(ts).toLocaleTimeString('en-IN', {
			hour: '2-digit',
			minute: '2-digit',
			hour12: true
		});
	}

	function getDateDividerLabel(ts: number): string {
		const target = new Date(ts);
		const today = new Date();
		const yesterday = new Date();
		yesterday.setDate(today.getDate() - 1);

		if (target.toDateString() === today.toDateString()) return 'Today';
		if (target.toDateString() === yesterday.toDateString()) return 'Yesterday';
		return target.toLocaleDateString('en-IN', {
			day: '2-digit',
			month: 'short',
			year: 'numeric'
		});
	}

	async function scrollToBottom(smooth = true) {
		await tick();
		if (!chatScrollEl) return;
		chatScrollEl.scrollTo({
			top: chatScrollEl.scrollHeight,
			behavior: smooth ? 'smooth' : 'auto'
		});
	}

	// Client-side direct RTDB read reset (zero Go backend load)
	function markChatAsReadClient(peerUid: string) {
		const me = auth.currentUser;
		if (!me || !peerUid) return;

		const inboxEntry = conversations.find((c) => c.peerUid === peerUid);
		if (!inboxEntry || (Number(inboxEntry.unreadCount) || 0) <= 0) return;

		void set(ref(rtdb, `dm_inbox/${me.uid}/${peerUid}/unreadCount`), 0).catch(() => {});
	}

	// Mount Emoji Picker web component dynamically when toggled open
	$effect(() => {
		if (!showEmojiPicker || !emojiPickerHostEl) return;

		let pickerEl: HTMLElement | null = null;
		let disposed = false;

		const handleEmojiSelect = (event: Event) => {
			const customEvt = event as CustomEvent<{ unicode?: string }>;
			const emoji = customEvt.detail?.unicode;
			if (!emoji) return;
			draftText = `${draftText}${emoji}`;
			triggerHaptic(ImpactStyle.Light);
		};

		(async () => {
			await import('emoji-picker-element');
			if (disposed || !emojiPickerHostEl) return;

			emojiPickerHostEl.innerHTML = '';
			const isDark = document.documentElement.classList.contains('dark');
			pickerEl = document.createElement('emoji-picker');
			pickerEl.className = isDark ? 'dark w-full' : 'light w-full';
			pickerEl.style.width = '100%';
			pickerEl.style.height = '265px';
			pickerEl.style.setProperty('--border-radius', '20px');
			pickerEl.style.setProperty('--border-color', 'transparent');
			pickerEl.style.setProperty('--background', isDark ? '#230613' : '#ffffff');
			pickerEl.style.setProperty('--input-border-radius', '12px');
			pickerEl.addEventListener('emoji-click', handleEmojiSelect);

			emojiPickerHostEl.appendChild(pickerEl);
		})();

		return () => {
			disposed = true;
			if (pickerEl) {
				pickerEl.removeEventListener('emoji-click', handleEmojiSelect);
			}
		};
	});

	// 1. Auth & Realtime Inbox Subscription (Direct RTDB)
	onMount(() => {
		let unsubInbox: (() => void) | null = null;

		const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}

			currentUser = firebaseUser;
			isAuthReady = true;

			if (unsubInbox) unsubInbox();
			const inboxRef = ref(rtdb, `dm_inbox/${firebaseUser.uid}`);
			unsubInbox = onValue(
				inboxRef,
				(snapshot) => {
					const raw = snapshot.val() as Record<string, InboxConversation> | null;
					if (!raw) {
						conversations = [];
						isInboxLoading = false;
						return;
					}

					conversations = Object.values(raw).filter((item) => item && item.peerUid);
					isInboxLoading = false;
				},
				() => {
					isInboxLoading = false;
				}
			);
		});

		return () => {
			unsubAuth();
			if (unsubInbox) unsubInbox();
		};
	});

	// 2. Resolve Active Peer whenever ?to=... changes
	$effect(() => {
		const target = toParam;
		const me = currentUser;

		if (!me || !target) {
			activePeer = null;
			peerError = '';
			isPeerLoading = false;
			olderMessages = [];
			liveMessages = [];
			pendingMessages = [];
			oldestLoadedKey = null;
			hasMoreHistory = true;
			sendError = '';
			showEmojiPicker = false;
			return;
		}

		// Fast path: match from already-loaded RTDB inbox
		const existing = conversations.find(
			(c) => c.peerUserId === target || c.peerUid === target
		);
		if (existing) {
			activePeer = {
				uid: existing.peerUid,
				userId: existing.peerUserId,
				username: existing.peerUsername,
				avatarUrl: existing.peerAvatarUrl,
				gender: existing.peerGender,
				richLevel: existing.peerRichLevel,
				charmLevel: existing.peerCharmLevel
			};
			peerError = '';
			isPeerLoading = false;
			return;
		}

		let cancelled = false;
		isPeerLoading = true;
		peerError = '';

		(async () => {
			try {
				const idToken = await me.getIdToken();
				const res = await fetch(
					`${PUBLIC_API_BASE_URL}/users/profile/${encodeURIComponent(target)}`,
					{
						headers: { Authorization: `Bearer ${idToken}` }
					}
				);
				const data = await res.json().catch(() => ({}));
				if (cancelled) return;

				if (!res.ok) {
					throw new Error(data.error || 'User is unavailable or cannot be messaged.');
				}
				if (data?.isSelf) {
					await goto('/messages', { replace: true });
					return;
				}
				if (data?.profile) {
					activePeer = {
						uid: data.profile.uid,
						userId: data.profile.userId,
						username: data.profile.username,
						avatarUrl: data.profile.avatarUrl,
						gender: data.profile.gender,
						richLevel: Number(data.profile.richLevel ?? 0),
						charmLevel: Number(data.profile.charmLevel ?? 0)
					};
				} else {
					throw new Error('Unable to load user profile.');
				}
			} catch (err: unknown) {
				if (!cancelled) {
					peerError =
						err instanceof Error ? err.message : 'Unable to start chat right now.';
					activePeer = null;
				}
			} finally {
				if (!cancelled) {
					isPeerLoading = false;
				}
			}
		})();

		return () => {
			cancelled = true;
		};
	});

	// 3. Subscribe to Realtime Chat Messages + Reset Unread Directly on Client
	$effect(() => {
		const me = currentUser;
		const peer = activePeer;

		if (!me || !peer) {
			olderMessages = [];
			liveMessages = [];
			oldestLoadedKey = null;
			hasMoreHistory = true;
			isChatLoading = false;
			return;
		}

		isChatLoading = true;
		olderMessages = [];
		liveMessages = [];
		oldestLoadedKey = null;
		hasMoreHistory = true;

		let isFirstBatch = true;
		const chatId = getDeterministicChatId(me.uid, peer.uid);
		const messagesQuery = query(
			ref(rtdb, `dm_messages/${chatId}`),
			orderByKey(),
			limitToLast(PAGE_SIZE)
		);

		const unsubMessages = onValue(
			messagesQuery,
			(snapshot) => {
				const wasNearBottom =
					!chatScrollEl ||
					chatScrollEl.scrollHeight - chatScrollEl.scrollTop - chatScrollEl.clientHeight < 150;

				const raw = snapshot.val() as Record<string, ChatMessage> | null;
				if (!raw) {
					liveMessages = [];
					hasMoreHistory = false;
				} else {
					const items = Object.entries(raw)
						.map(([key, val]) => ({
							...val,
							id: val.id || key
						}))
						.sort((a, b) => a.id.localeCompare(b.id));

					liveMessages = items;

					if (isFirstBatch) {
						oldestLoadedKey = items.length > 0 ? items[0].id : null;
						hasMoreHistory = items.length >= PAGE_SIZE;
					}
				}

				isChatLoading = false;
				markChatAsReadClient(peer.uid);

				if (isFirstBatch) {
					isFirstBatch = false;
					void scrollToBottom(false);
				} else if (wasNearBottom) {
					void scrollToBottom(true);
				}
			},
			() => {
				isChatLoading = false;
			}
		);

		return () => {
			unsubMessages();
		};
	});

	$effect(() => {
		if (activePeer && conversations.length > 0) {
			markChatAsReadClient(activePeer.uid);
		}
	});

	// 4. Infinite Scroll Upwards for Previous Messages
	async function loadOlderMessages() {
		if (
			!currentUser ||
			!activePeer ||
			isLoadingMore ||
			!hasMoreHistory ||
			!oldestLoadedKey ||
			!chatScrollEl
		) {
			return;
		}

		isLoadingMore = true;
		const prevScrollHeight = chatScrollEl.scrollHeight;
		const prevScrollTop = chatScrollEl.scrollTop;

		try {
			const chatId = getDeterministicChatId(currentUser.uid, activePeer.uid);
			const olderQuery = query(
				ref(rtdb, `dm_messages/${chatId}`),
				orderByKey(),
				endBefore(oldestLoadedKey),
				limitToLast(PAGE_SIZE)
			);

			const snap = await get(olderQuery);
			const raw = snap.val() as Record<string, ChatMessage> | null;

			if (!raw) {
				hasMoreHistory = false;
				return;
			}

			const fetched = Object.entries(raw)
				.map(([key, val]) => ({
					...val,
					id: val.id || key
				}))
				.sort((a, b) => a.id.localeCompare(b.id));

			if (fetched.length === 0) {
				hasMoreHistory = false;
				return;
			}

			oldestLoadedKey = fetched[0].id;
			if (fetched.length < PAGE_SIZE) {
				hasMoreHistory = false;
			}

			const existingIds = new Set(olderMessages.map((m) => m.id));
			const uniqueNewOlder = fetched.filter((m) => !existingIds.has(m.id));
			olderMessages = [...uniqueNewOlder, ...olderMessages];

			await tick();
			if (chatScrollEl) {
				const newScrollHeight = chatScrollEl.scrollHeight;
				chatScrollEl.scrollTop = newScrollHeight - prevScrollHeight + prevScrollTop;
			}
		} catch {
			// Ignore transient pagination read error
		} finally {
			isLoadingMore = false;
		}
	}

	function handleChatScroll(e: Event) {
		const el = e.currentTarget as HTMLDivElement;
		if (el.scrollTop <= 80 && hasMoreHistory && !isLoadingMore && !isChatLoading) {
			void loadOlderMessages();
		}
	}

	function openConversation(conv: InboxConversation) {
		triggerHaptic(ImpactStyle.Light);
		void goto(`/messages?to=${encodeURIComponent(conv.peerUserId || conv.peerUid)}`);
	}

	function closeActiveChat() {
		triggerHaptic(ImpactStyle.Light);
		showEmojiPicker = false;
		void goto('/messages');
	}

	function showOfficialPlaceholder(label: string) {
		triggerHaptic(ImpactStyle.Light);
		const msg = `${label} will appear here soon.`;
		officialNoticeBanner = msg;
		setTimeout(() => {
			if (officialNoticeBanner === msg) {
				officialNoticeBanner = '';
			}
		}, 2400);
	}

	// Write message via Go Backend (permanent; no delete/unsend)
	async function handleSendMessage(e?: SubmitEvent) {
		if (e) e.preventDefault();
		if (!currentUser || !activePeer || isSending) return;

		const trimmed = draftText.trim();
		if (!trimmed) return;

		triggerHaptic(ImpactStyle.Light);
		sendError = '';
		draftText = '';
		showEmojiPicker = false;

		const clientMsgId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
		const chatId = getDeterministicChatId(currentUser.uid, activePeer.uid);

		const optimisticMsg: ChatMessage = {
			id: clientMsgId,
			chatId,
			senderUid: currentUser.uid,
			senderUserId: '',
			receiverUid: activePeer.uid,
			text: trimmed,
			createdAt: Date.now(),
			clientMsgId,
			pending: true
		};

		pendingMessages = [...pendingMessages, optimisticMsg];
		void scrollToBottom(true);
		isSending = true;

		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(`${PUBLIC_API_BASE_URL}/messages/send`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({
					toUid: activePeer.uid,
					toUserId: activePeer.userId,
					text: trimmed,
					clientMsgId
				})
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Failed to send message.');
			}

			pendingMessages = pendingMessages.filter((m) => m.clientMsgId !== clientMsgId);
		} catch (err: unknown) {
			pendingMessages = pendingMessages.filter((m) => m.clientMsgId !== clientMsgId);
			draftText = trimmed;
			notifyHaptic(NotificationType.Error);
			sendError = err instanceof Error ? err.message : 'Unable to send message.';
		} finally {
			isSending = false;
		}
	}
</script>

<svelte:head>
	<title>{activePeer ? `${activePeer.username} • Messages` : 'Messages • VibeLive'}</title>
</svelte:head>

{#if !isAuthReady}
	<!-- Shimmer Skeleton Screen matching Profile page (#f8f5fb) -->
	<div
		class="min-h-dvh w-full bg-[#f8f5fb] px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[calc(7.5rem+env(safe-area-inset-bottom))] text-zinc-900 dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
	>
		<div class="mx-auto max-w-[460px] space-y-3.5">
			<div class="mb-4 px-1">
				<div class="h-7 w-28 animate-pulse rounded-xl bg-pink-200/55 dark:bg-white/10"></div>
			</div>
			<div
				class="divide-y divide-pink-100 rounded-[24px] border border-pink-200/70 bg-white/95 shadow-[0_12px_32px_rgba(255,46,147,0.08)] dark:divide-pink-300/10 dark:border-pink-300/20 dark:bg-[#230613]/92"
			>
				{#each [1, 2, 3, 4] as row (row)}
					<div class="flex items-center gap-3.5 px-4 py-3.5">
						<div class="h-11 w-11 shrink-0 animate-pulse rounded-full bg-pink-100 dark:bg-white/12"></div>
						<div class="flex-1 space-y-2">
							<div class="flex items-center justify-between">
								<div class="h-4 w-28 animate-pulse rounded-lg bg-pink-100 dark:bg-white/12"></div>
								<div class="h-3 w-10 animate-pulse rounded-md bg-pink-100/80 dark:bg-white/10"></div>
							</div>
							<div class="h-3.5 w-3/4 animate-pulse rounded-lg bg-pink-100/60 dark:bg-white/[0.08]"></div>
						</div>
					</div>
				{/each}
			</div>
		</div>
	</div>
{:else if toParam}
	<!-- ===================================================================== -->
	<!-- VIEW 2: ACTIVE 1-TO-1 CHAT SCREEN (?to=<userId>)                      -->
	<!-- ===================================================================== -->
	<div
		class="flex h-dvh w-full flex-col overflow-hidden bg-[#f8f5fb] text-zinc-900 dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
	>
		<!-- Sticky Chat Header (Click Avatar or Username -> Redirect to Peer Profile) -->
		<header
			class="z-20 flex shrink-0 items-center gap-3 border-b border-pink-200/70 bg-white/95 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 shadow-[0_8px_24px_rgba(255,46,147,0.06)] backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#230613]/92"
		>
			<button
				type="button"
				onclick={closeActiveChat}
				aria-label="Back to messages"
				class="flex h-10 w-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-2xl border border-pink-200/70 bg-pink-50/80 text-zinc-800 transition hover:bg-pink-100/80 active:scale-95 dark:border-pink-300/20 dark:bg-white/[0.06] dark:text-white"
			>
				<ArrowLeft class="h-5 w-5" />
			</button>

			{#if isPeerLoading}
				<div class="flex flex-1 items-center gap-3">
					<div class="h-11 w-11 shrink-0 animate-pulse rounded-full bg-pink-100 dark:bg-white/15"></div>
					<div class="space-y-1.5">
						<div class="h-4 w-28 animate-pulse rounded-lg bg-pink-100 dark:bg-white/15"></div>
						<div class="h-3 w-20 animate-pulse rounded-md bg-pink-100/80 dark:bg-white/10"></div>
					</div>
				</div>
			{:else if activePeer}
				<button
					type="button"
					onclick={() => {
						triggerHaptic(ImpactStyle.Light);
						void goto(`/u/${encodeURIComponent(activePeer!.userId)}`);
					}}
					class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left transition active:opacity-80"
				>
					<AvatarFrame
						avatarUrl={activePeer.avatarUrl}
						username={activePeer.username}
						size="sm"
					/>
					<div class="min-w-0 flex-1">
						<p class="truncate text-sm font-extrabold text-zinc-900 dark:text-white">
							{activePeer.username}
						</p>
						<p class="truncate text-[11px] font-medium text-zinc-500 dark:text-pink-200/60">
							ID: {activePeer.userId}
						</p>
					</div>
				</button>
			{:else}
				<div class="flex-1">
					<p class="text-sm font-bold text-zinc-900 dark:text-white">Chat Unavailable</p>
				</div>
			{/if}
		</header>

		<!-- Scrollable Chat Messages Area with Infinite Scroll Upwards -->
		<div
			bind:this={chatScrollEl}
			onscroll={handleChatScroll}
			onclick={() => {
				if (showEmojiPicker) showEmojiPicker = false;
			}}
			role="presentation"
			class="mx-auto flex w-full max-w-[480px] flex-1 flex-col overflow-y-auto px-4 py-4"
		>
			{#if peerError}
				<div
					class="my-auto flex flex-col items-center rounded-[24px] border border-pink-200/70 bg-white/95 p-7 text-center shadow-[0_12px_32px_rgba(255,46,147,0.08)] dark:border-pink-300/20 dark:bg-[#230613]/92"
				>
					<div
						class="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300"
					>
						<ShieldAlert class="h-6 w-6" />
					</div>
					<h3 class="mt-3.5 text-base font-extrabold text-zinc-900 dark:text-white">
						Cannot Open Chat
					</h3>
					<p class="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-pink-200/70">
						{peerError}
					</p>
					<button
						type="button"
						onclick={closeActiveChat}
						class="mt-5 rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-5 py-2.5 text-xs font-bold text-white shadow-md active:scale-95"
					>
						Back to Messages
					</button>
				</div>
			{:else if isPeerLoading || isChatLoading}
				<!-- Shimmer Skeleton Bubbles -->
				<div class="space-y-3.5 pt-2">
					<div class="flex justify-start">
						<div
							class="h-12 w-52 animate-pulse rounded-2xl rounded-bl-sm bg-white shadow-2xs dark:bg-white/10"
						></div>
					</div>
					<div class="flex justify-end">
						<div
							class="h-11 w-44 animate-pulse rounded-2xl rounded-br-sm bg-pink-200/75 dark:bg-pink-500/20"
						></div>
					</div>
					<div class="flex justify-start">
						<div
							class="h-16 w-64 animate-pulse rounded-2xl rounded-bl-sm bg-white shadow-2xs dark:bg-white/10"
						></div>
					</div>
					<div class="flex justify-end">
						<div
							class="h-12 w-56 animate-pulse rounded-2xl rounded-br-sm bg-pink-200/75 dark:bg-pink-500/20"
						></div>
					</div>
				</div>
			{:else if combinedMessages.length === 0 && activePeer}
				<div class="my-auto flex flex-col items-center px-6 text-center">
					<AvatarFrame
						avatarUrl={activePeer.avatarUrl}
						username={activePeer.username}
						size="md"
					/>
					<h3 class="mt-3.5 text-base font-extrabold text-zinc-900 dark:text-white">
						{activePeer.username}
					</h3>
					<p class="mt-1 max-w-[230px] text-xs leading-relaxed text-zinc-500 dark:text-pink-200/60">
						Say hello to start chatting.
					</p>
				</div>
			{:else}
				<!-- Top Infinite Scroll Indicator -->
				{#if isLoadingMore}
					<div class="mb-3 space-y-2">
						<div class="flex justify-start">
							<div
								class="h-9 w-40 animate-pulse rounded-2xl bg-white shadow-2xs dark:bg-white/10"
							></div>
						</div>
						<div class="flex justify-end">
							<div
								class="h-9 w-36 animate-pulse rounded-2xl bg-pink-200/75 dark:bg-pink-500/15"
							></div>
						</div>
					</div>
				{:else if !hasMoreHistory && combinedMessages.length >= PAGE_SIZE}
					<div class="mb-3 text-center">
						<span
							class="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase dark:text-pink-200/35"
						>
							Beginning of conversation
						</span>
					</div>
				{/if}

				<div class="space-y-2.5">
					{#each combinedMessages as msg, idx (msg.id)}
						{@const isMine = msg.senderUid === currentUser?.uid}
						{@const prevMsg = idx > 0 ? combinedMessages[idx - 1] : null}
						{@const showDateDivider =
							!prevMsg ||
							new Date(prevMsg.createdAt).toDateString() !==
								new Date(msg.createdAt).toDateString()}

						{#if showDateDivider && msg.createdAt}
							<div class="my-3 flex justify-center">
								<span
									class="rounded-full border border-pink-200/70 bg-white/95 px-3 py-0.5 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase shadow-2xs dark:border-pink-300/20 dark:bg-[#230613]/90 dark:text-pink-200/60"
								>
									{getDateDividerLabel(msg.createdAt)}
								</span>
							</div>
						{/if}

						<div class="flex w-full {isMine ? 'justify-end' : 'justify-start'}">
							<div
								class="max-w-[78%] rounded-[20px] px-3.5 py-2.5 {isMine
									? 'rounded-br-md bg-gradient-to-br from-[#ff2e93] to-[#d81b6f] text-white shadow-[0_8px_20px_rgba(255,46,147,0.24)]'
									: 'rounded-bl-md border border-pink-200/70 bg-white/95 text-zinc-900 shadow-[0_6px_18px_rgba(255,46,147,0.06)] dark:border-pink-300/20 dark:bg-[#230613]/92 dark:text-white/95'}"
							>
								<p class="text-[13.5px] leading-relaxed break-words whitespace-pre-wrap">
									{msg.text}
								</p>
								<div
									class="mt-1 flex items-center justify-end gap-1 text-[10px] {isMine
										? 'text-white/80'
										: 'text-zinc-400 dark:text-pink-200/45'}"
								>
									<span>{formatBubbleTime(msg.createdAt)}</span>
									{#if isMine}
										{#if msg.pending}
											<Clock class="h-3 w-3 opacity-80" />
										{:else}
											<CheckCheck class="h-3.5 w-3.5 text-white" />
										{/if}
									{/if}
								</div>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</div>

		<!-- Error Toast above Input -->
		{#if sendError}
			<div class="mx-auto w-full max-w-[480px] px-4 pb-1.5">
				<div
					class="flex items-center justify-between rounded-2xl border border-rose-300/70 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-600 dark:border-rose-400/30 dark:bg-rose-950/90 dark:text-rose-200"
				>
					<span>{sendError}</span>
					<button
						type="button"
						onclick={() => (sendError = '')}
						class="ml-2 text-rose-500 dark:text-rose-300"
					>
						<X class="h-3.5 w-3.5" />
					</button>
				</div>
			</div>
		{/if}

		<!-- Bottom Message Composer Bar (Zero blue focus box + Emoji button + Send) -->
		{#if activePeer && !peerError}
			<div
				class="shrink-0 border-t border-pink-200/70 bg-white/95 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(255,46,147,0.05)] backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#230613]/92"
			>
				<form
					onsubmit={handleSendMessage}
					class="mx-auto flex w-full max-w-[480px] items-center gap-2"
				>
					<div
						class="flex h-11 flex-1 items-center gap-1.5 rounded-full border border-pink-200/80 bg-[#f8f5fb] pr-3.5 pl-1.5 transition focus-within:border-[#ff2e93]/50 focus-within:bg-white dark:border-pink-300/20 dark:bg-white/[0.06] dark:focus-within:bg-[#2d0717]"
					>
						<button
							type="button"
							onclick={() => {
								triggerHaptic(ImpactStyle.Light);
								showEmojiPicker = !showEmojiPicker;
							}}
							aria-label="Toggle emoji picker"
							class="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition outline-none {showEmojiPicker
								? 'bg-[#ff2e93] text-white'
								: 'text-zinc-500 hover:bg-pink-100/80 hover:text-[#ff2e93] dark:text-pink-200/65 dark:hover:bg-white/10'}"
						>
							<Smile class="h-5 w-5" />
						</button>

						<input
							type="text"
							bind:value={draftText}
							onfocus={() => (showEmojiPicker = false)}
							maxlength={1000}
							placeholder="Write a message..."
							class="chat-clean-input h-full w-full appearance-none border-0 bg-transparent text-sm text-zinc-900 placeholder-zinc-400 shadow-none ring-0 outline-none dark:text-white dark:placeholder-pink-200/40"
						/>
					</div>

					<button
						type="submit"
						disabled={!draftText.trim() || isSending}
						aria-label="Send message"
						class="flex h-11 w-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-gradient-to-tr from-[#ff2e93] to-[#d81b6f] text-white shadow-[0_8px_20px_rgba(255,46,147,0.32)] transition outline-none active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
					>
						<Send class="h-4 w-4 translate-x-[-1px]" />
					</button>
				</form>

				<!-- Expandable Emoji Picker Drawer -->
				{#if showEmojiPicker}
					<div
						class="mx-auto mt-2.5 w-full max-w-[480px] overflow-hidden rounded-[22px] border border-pink-200/75 bg-white shadow-[0_12px_32px_rgba(255,46,147,0.1)] dark:border-pink-300/20 dark:bg-[#230613]"
					>
						<div bind:this={emojiPickerHostEl} class="w-full"></div>
					</div>
				{/if}
			</div>
		{/if}
	</div>
{:else}
	<!-- ===================================================================== -->
	<!-- VIEW 1: MESSAGES INBOX (Matching Profile Page #f8f5fb Light Design)   -->
	<!-- ===================================================================== -->
	<div
		class="relative h-dvh w-full overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
	>
		<!-- Ambient Glow (Dark Mode) -->
		<div
			class="pointer-events-none fixed top-10 left-1/2 hidden h-64 w-64 -translate-x-1/2 rounded-full bg-[#ff2e93]/20 blur-[75px] dark:block"
		></div>

		<div
			class="relative z-10 mx-auto flex w-full max-w-[460px] flex-col px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[calc(7.5rem+env(safe-area-inset-bottom))]"
		>
			<!-- Top Title (Same style as My Account) -->
			<header class="mb-4 flex items-center justify-between px-1">
				<h1 class="text-xl font-black tracking-tight text-zinc-900 dark:text-white">Messages</h1>
			</header>

			<main class="flex flex-col gap-3.5">
				<!-- Pinned Top Official Card: System Messages & Admin Messages -->
				<section class="space-y-2">
					<div
						class="divide-y divide-pink-100 overflow-hidden rounded-[24px] border border-pink-200/70 bg-white/95 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:divide-pink-300/10 dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
					>
						<!-- System Messages -->
						<button
							type="button"
							onclick={() => showOfficialPlaceholder('System Messages')}
							class="flex w-full cursor-pointer touch-manipulation items-center justify-between px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
						>
							<div class="flex items-center gap-3">
								<span
									class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300"
								>
									<Bell class="h-[19px] w-[19px]" />
								</span>
								<div class="min-w-0">
									<p class="text-sm font-semibold text-zinc-900 dark:text-white">
										System Messages
									</p>
									<p class="truncate text-xs text-zinc-500 dark:text-pink-200/55">
										Account alerts &amp; activity updates
									</p>
								</div>
							</div>
							<ChevronRight class="h-4 w-4 shrink-0 text-zinc-400 dark:text-pink-200/45" />
						</button>

						<!-- Admin Messages -->
						<button
							type="button"
							onclick={() => showOfficialPlaceholder('Admin Messages')}
							class="flex w-full cursor-pointer touch-manipulation items-center justify-between px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
						>
							<div class="flex items-center gap-3">
								<span
									class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ff2e93]/12 text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]"
								>
									<ShieldCheck class="h-[19px] w-[19px]" />
								</span>
								<div class="min-w-0">
									<p class="text-sm font-semibold text-zinc-900 dark:text-white">
										Admin Messages
									</p>
									<p class="truncate text-xs text-zinc-500 dark:text-pink-200/55">
										Official notices from VibeLive
									</p>
								</div>
							</div>
							<ChevronRight class="h-4 w-4 shrink-0 text-zinc-400 dark:text-pink-200/45" />
						</button>
					</div>

					{#if officialNoticeBanner}
						<div
							class="rounded-2xl border border-pink-200/80 bg-white/95 px-3.5 py-2 text-center text-xs font-semibold text-[#ff2e93] shadow-2xs dark:border-pink-300/20 dark:bg-[#230613]/92 dark:text-pink-200"
						>
							{officialNoticeBanner}
						</div>
					{/if}
				</section>

				<!-- Direct Conversations List (Completely hidden if inbox is empty) -->
				{#if isInboxLoading}
					<div
						class="divide-y divide-pink-100 overflow-hidden rounded-[24px] border border-pink-200/70 bg-white/95 shadow-[0_12px_32px_rgba(255,46,147,0.08)] dark:divide-pink-300/10 dark:border-pink-300/20 dark:bg-[#230613]/92"
					>
						{#each [1, 2, 3] as item (item)}
							<div class="flex items-center gap-3.5 px-4 py-3.5">
								<div class="h-12 w-12 shrink-0 animate-pulse rounded-full bg-pink-100 dark:bg-white/12"></div>
								<div class="flex-1 space-y-2">
									<div class="flex items-center justify-between">
										<div class="h-4 w-28 animate-pulse rounded-lg bg-pink-100 dark:bg-white/12"></div>
										<div class="h-3 w-10 animate-pulse rounded-md bg-pink-100/80 dark:bg-white/10"></div>
									</div>
									<div class="h-3.5 w-3/4 animate-pulse rounded-lg bg-pink-100/60 dark:bg-white/[0.08]"></div>
								</div>
							</div>
						{/each}
					</div>
				{:else if sortedConversations.length > 0}
					<section
						class="divide-y divide-pink-100 overflow-hidden rounded-[24px] border border-pink-200/70 bg-white/95 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:divide-pink-300/10 dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
					>
						{#each sortedConversations as conv (conv.peerUid)}
							{@const isLastMine = conv.lastSenderUid === currentUser?.uid}
							{@const unreadNum = Number(conv.unreadCount) || 0}
							{@const hasUnread = unreadNum > 0}

							<button
								type="button"
								onclick={() => openConversation(conv)}
								class="flex w-full cursor-pointer touch-manipulation items-start gap-3.5 px-4 py-3.5 text-left transition active:scale-[0.99] {hasUnread
									? 'bg-pink-50/75 hover:bg-pink-50 dark:bg-[#ff2e93]/10 dark:hover:bg-[#ff2e93]/15'
									: 'hover:bg-pink-50/50 dark:hover:bg-white/5'}"
							>
								<AvatarFrame
									avatarUrl={conv.peerAvatarUrl}
									username={conv.peerUsername}
									size="sm"
								/>

								<div class="min-w-0 flex-1">
									<!-- Top Row: Username + Per-Conversation Unread Count right beside Username -->
									<div class="flex items-center justify-between gap-2">
										<div class="flex min-w-0 items-center gap-2">
											<p class="truncate text-sm font-bold text-zinc-900 dark:text-white">
												{conv.peerUsername || 'VibeLive User'}
											</p>
											{#if hasUnread}
												<span
													class="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#ff2e93] px-1.5 text-[10px] font-bold text-white shadow-[0_0_8px_rgba(255,46,147,0.45)]"
												>
													{unreadNum > 99 ? '99+' : unreadNum}
												</span>
											{/if}
										</div>

										<span
											class="shrink-0 text-[11px] font-medium {hasUnread
												? 'font-semibold text-[#ff2e93] dark:text-[#ff6bb5]'
												: 'text-zinc-400 dark:text-pink-200/45'}"
										>
											{formatRelativeTime(conv.lastMessageAt)}
										</span>
									</div>

									<!-- Bottom Row: Up to 2 lines preview of the last message -->
									<div class="mt-1 flex items-end justify-between gap-2">
										<p
											class="line-clamp-2 text-xs leading-relaxed break-words {hasUnread
												? 'font-semibold text-zinc-800 dark:text-white/95'
												: 'text-zinc-500 dark:text-pink-200/60'}"
										>
											{#if isLastMine}
												<span class="text-zinc-400 dark:text-pink-300/70">You: </span>
											{/if}
											{conv.lastMessage}
										</p>

										{#if !hasUnread && isLastMine}
											<Check class="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400 dark:text-pink-200/40" />
										{/if}
									</div>
								</div>
							</button>
						{/each}
					</section>
				{/if}
			</main>
		</div>
	</div>

	<BottomNav />
{/if}

<style>
	.chat-clean-input,
	.chat-clean-input:focus,
	.chat-clean-input:focus-visible,
	.chat-clean-input:active {
		outline: none !important;
		box-shadow: none !important;
		border: 0 !important;
		-webkit-tap-highlight-color: transparent;
	}
</style>
