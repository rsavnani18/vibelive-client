<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { apiFetch, wakeGamesEngine } from '#lib/apiConfig';
	import { auth, db } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import { isPartyRoomStaleClient, parsePartyRoom, type PartyRoom } from '#lib/party';
	import Navbar, { type NavTab } from '#lib/components/layout/Navbar.svelte';
	import HorizontalTabs, { type TabPanel } from '#lib/components/layout/HorizontalTabs.svelte';
	import BottomNav from '#lib/components/layout/BottomNav.svelte';
	import PopularParty from '#lib/components/home/popularParty.svelte';
	import FollowingParty from '#lib/components/home/FollowingParty.svelte';
	import NearByParty from '#lib/components/home/NearByParty.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { Radio, RefreshCw } from '@lucide/svelte';
	import { Button } from '#lib/components/ui/button';

	const STALE_CLEANUP_COOLDOWN_MS = 60_000;
	const MAX_CLEANUP_PER_SWEEP = 5;

	interface UserProfile {
		uid: string;
		userId: string;
		username: string;
		avatarUrl: string;
		city?: string;
		country?: string;
		lat?: number;
		lng?: number;
		richLevel: number;
		charmLevel: number;
		isProfileComplete: boolean;
		isBlocked: boolean;
	}

	const tabs: NavTab[] = [
		{ id: 'popular', label: 'Popular' },
		{ id: 'following', label: 'Following' },
		{ id: 'nearby', label: 'Near By' }
	];

	let activeTabIndex = $state(0);
	let user = $state<UserProfile | null>(null);
	let isCheckingSession = $state(true);
	let errorMsg = $state('');
	let statusToast = $state('');
	let refreshNonce = $state(0);

	let rawActiveRooms = $state<PartyRoom[]>([]);
	let nowTick = $state(Date.now());
	let roomsLoading = $state(true);
	let roomsError = $state('');
	let unsubRooms: (() => void) | null = null;
	let toastTimer: ReturnType<typeof setTimeout> | null = null;

	const cleanupAttemptedAt = new Map<string, number>();

	let activeRooms = $derived(
		rawActiveRooms.filter((r) => !isPartyRoomStaleClient(r, nowTick))
	);

	let myActiveRoom = $derived(
		user ? activeRooms.find((r) => r.ownerUid === user?.uid && r.isActive) ?? null : null
	);

	let panels = $derived<TabPanel[]>([
		{
			id: 'popular',
			component: PopularParty,
			props: {
				user,
				rooms: activeRooms,
				roomsLoading,
				roomsError,
				refreshNonce,
				onRetryRooms: () => void startRoomsListener()
			}
		},
		{
			id: 'following',
			component: FollowingParty,
			props: {
				user,
				rooms: activeRooms,
				roomsLoading,
				roomsError,
				refreshNonce,
				onRetryRooms: () => void startRoomsListener()
			}
		},
		{
			id: 'nearby',
			component: NearByParty,
			props: {
				user,
				rooms: activeRooms,
				roomsLoading,
				roomsError,
				refreshNonce,
				onRetryRooms: () => void startRoomsListener()
			}
		}
	]);

	function showStatusToast(msg: string) {
		if (toastTimer) clearTimeout(toastTimer);
		statusToast = msg;
		toastTimer = setTimeout(() => {
			if (statusToast === msg) statusToast = '';
		}, 2600);
	}

	function stopRoomsListener() {
		if (unsubRooms) {
			unsubRooms();
			unsubRooms = null;
		}
	}

	async function triggerStaleRoomCleanup(rooms: PartyRoom[], force = false) {
		const currentUser = auth.currentUser;
		if (!currentUser) return;

		const now = Date.now();
		const targets = rooms
			.filter((r) => /^\d{9}$/.test(r.roomId) && isPartyRoomStaleClient(r, now))
			.filter((r) => {
				if (force) return true;
				const last = cleanupAttemptedAt.get(r.roomId) ?? 0;
				return now - last > STALE_CLEANUP_COOLDOWN_MS;
			})
			.slice(0, MAX_CLEANUP_PER_SWEEP);

		if (targets.length === 0) return;

		try {
			const idToken = await currentUser.getIdToken();
			await Promise.allSettled(
				targets.map((room) => {
					cleanupAttemptedAt.set(room.roomId, Date.now());
					return apiFetch('/party/verify-or-close', {
						method: 'POST',
						headers: {
							'Content-Type': 'application/json',
							Authorization: `Bearer ${idToken}`
						},
						body: JSON.stringify({ roomId: room.roomId })
					});
				})
			);
		} catch {
			// Best-effort background verification
		}
	}

	function startRoomsListener(silent = false): Promise<void> {
		stopRoomsListener();
		if (!silent) {
			roomsLoading = true;
		}
		roomsError = '';

		const q = query(
			collection(db, 'party_rooms'),
			where('isActive', '==', true),
			limit(100)
		);

		return new Promise((resolve) => {
			let settled = false;
			const done = () => {
				if (settled) return;
				settled = true;
				resolve();
			};
			const safetyTimer = setTimeout(done, 1600);

			unsubRooms = onSnapshot(
				q,
				(snap) => {
					clearTimeout(safetyTimer);
					const parsed = snap.docs.map((d) =>
						parsePartyRoom(d.id, d.data() as Record<string, unknown>)
					);
					nowTick = Date.now();
					rawActiveRooms = parsed;
					roomsLoading = false;
					roomsError = '';
					void triggerStaleRoomCleanup(parsed, false);
					done();
				},
				() => {
					clearTimeout(safetyTimer);
					roomsError = 'Unable to load live party rooms.';
					roomsLoading = false;
					done();
				}
			);
		});
	}

	async function handlePullRefresh() {
		nowTick = Date.now();
		refreshNonce += 1;
		await Promise.allSettled([
			triggerStaleRoomCleanup(rawActiveRooms, true),
			startRoomsListener(true)
		]);
	}

	async function handlePartyCta() {
		void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
		if (myActiveRoom) {
			await goto(`/party/${myActiveRoom.roomId}`);
			return;
		}
		await goto('/create-party');
	}

	async function syncSession() {
		isCheckingSession = true;
		errorMsg = '';

		const firebaseUser = auth.currentUser;
		if (!firebaseUser) {
			await goto('/login', { replace: true });
			return;
		}

		try {
			const idToken = await firebaseUser.getIdToken();
			const res = await apiFetch(`/auth/sync`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				}
			});

			const data = await res.json().catch(() => ({}));
			if (res.status === 401 || res.status === 403 || data?.user?.isBlocked) {
				await logoutUser();
				await goto('/login', { replace: true });
				return;
			}

			if (!res.ok || !data?.user) {
				throw new Error(data.error || 'Unable to verify session.');
			}

			if (!data.user.isProfileComplete) {
				await goto('/onboarding', { replace: true });
				return;
			}

			user = data.user;
			void startRoomsListener(false);
		} catch (err: unknown) {
			errorMsg =
				err instanceof Error ? err.message : 'Connection failed. Please check your internet.';
		} finally {
			isCheckingSession = false;
		}
	}

	onMount(() => {
		// Silent background ping to wake Render games engine (/health) on Home entry
		void wakeGamesEngine();

		if (page.url.searchParams.get('ended') === '1') {
			showStatusToast('Host ended the party room');
			try {
				const cleanUrl = new URL(window.location.href);
				cleanUrl.searchParams.delete('ended');
				window.history.replaceState(window.history.state, '', cleanUrl.pathname + cleanUrl.search);
			} catch {
				// Ignore
			}
		}

		const staleTimer = setInterval(() => {
			nowTick = Date.now();
			if (rawActiveRooms.length > 0) {
				void triggerStaleRoomCleanup(rawActiveRooms, false);
			}
		}, 15_000);

		const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
			unsubscribe();

			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}

			await syncSession();
		});

		return () => {
			clearInterval(staleTimer);
			if (toastTimer) clearTimeout(toastTimer);
			unsubscribe();
			stopRoomsListener();
		};
	});
</script>

{#if isCheckingSession}
	<div
		class="flex h-dvh w-full flex-col bg-[#f8f5fb] text-zinc-900 dark:bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] dark:text-white"
	>
		<div
			class="flex items-center justify-between border-b border-pink-200/70 bg-white/95 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#220512]/92"
		>
			<div class="flex items-center gap-4">
				<div class="h-5 w-16 animate-pulse rounded-full bg-pink-200/60 dark:bg-white/15"></div>
				<div class="h-4 w-16 animate-pulse rounded-full bg-pink-100 dark:bg-white/10"></div>
				<div class="h-4 w-14 animate-pulse rounded-full bg-pink-100 dark:bg-white/10"></div>
			</div>
			<div class="flex items-center gap-2">
				<div class="h-10 w-10 animate-pulse rounded-full bg-pink-100 dark:bg-white/10"></div>
				<div class="h-10 w-10 animate-pulse rounded-full bg-amber-100 dark:bg-amber-400/15"></div>
			</div>
		</div>
		<div class="mx-auto grid w-full max-w-[480px] grid-cols-2 gap-3 p-4">
			{#each Array.from({ length: 6 }) as _, i (i)}
				<div
					class="aspect-square w-full animate-pulse rounded-[22px] border border-pink-200/70 bg-white/90 shadow-sm dark:border-pink-300/12 dark:bg-[#230613]/90"
				></div>
			{/each}
		</div>
		<BottomNav />
	</div>
{:else if errorMsg && !user}
	<div
		class="flex h-dvh w-full flex-col items-center justify-center bg-[#f8f5fb] px-6 text-center text-zinc-900 dark:bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] dark:text-white"
	>
		<div
			class="w-full max-w-xs rounded-[26px] border border-rose-300/60 bg-white/95 p-6 shadow-lg backdrop-blur-xl dark:border-rose-400/30 dark:bg-[#230613]/92"
		>
			<p class="text-xs font-medium text-rose-600 dark:text-rose-200">{errorMsg}</p>
			<Button
				type="button"
				onclick={syncSession}
				class="mt-4 h-10 w-full rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] text-xs font-bold tracking-wider text-white uppercase"
			>
				<RefreshCw class="mr-2 h-3.5 w-3.5" />
				Retry
			</Button>
		</div>
	</div>
{:else}
	<div
		class="relative flex h-dvh w-full flex-col overflow-hidden bg-[#f8f5fb] text-zinc-900 dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
	>
		<!-- Ambient Background Glow (Dark Mode) -->
		<div
			class="pointer-events-none absolute top-16 left-1/2 hidden h-64 w-64 -translate-x-1/2 rounded-full bg-[#ff2e93]/18 blur-[75px] dark:block"
		></div>

		{#if statusToast}
			<div
				class="pointer-events-none fixed top-[calc(4.5rem+env(safe-area-inset-top))] left-1/2 z-50 -translate-x-1/2 rounded-full border border-pink-300/35 bg-[#230613]/95 px-4 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-xl backdrop-blur-xl"
			>
				{statusToast}
			</div>
		{/if}

		<!-- Fixed Top Header (Tabs Left + Search & Trophy Right) -->
		<Navbar {tabs} bind:activeIndex={activeTabIndex} />

		<!-- Horizontal Swipeable Tab Content + Pull-to-Refresh -->
		<HorizontalTabs {panels} bind:activeIndex={activeTabIndex} onRefresh={handlePullRefresh} />

		<!-- Floating Center CTA Above BottomNav -->
		<div
			class="pointer-events-none fixed inset-x-0 bottom-[calc(5.35rem+env(safe-area-inset-bottom))] z-[35] flex justify-center px-4 select-none"
		>
			<button
				type="button"
				onclick={handlePartyCta}
				class="pointer-events-auto inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-pink-200/40 bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#c920a8] px-6 text-xs font-extrabold tracking-[0.12em] text-white uppercase shadow-[0_10px_28px_rgba(255,46,147,0.4),inset_0_1px_0_rgba(255,255,255,0.3)] transition-all hover:brightness-110 active:scale-95"
			>
				{#if myActiveRoom}
					<span class="h-2 w-2 animate-pulse rounded-full bg-white shadow-[0_0_8px_#fff]"></span>
					<span>Resume Party</span>
				{:else}
					<Radio class="h-4 w-4" />
					<span>Start Party</span>
				{/if}
			</button>
		</div>

		<!-- Persistent Native Bottom Dock -->
		<BottomNav />
	</div>
{/if}
