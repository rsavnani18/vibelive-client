<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth, db } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import {
		fetchUserLevelDetails,
		type LevelTrackProgress
	} from '#lib/stores/levelBadges.svelte';
	import TierShowcaseArc from '#lib/components/profile/level/TierShowcaseArc.svelte';
	import LevelProgressCard from '#lib/components/profile/level/LevelProgressCard.svelte';
	import TierIdentityPreview from '#lib/components/profile/level/TierIdentityPreview.svelte';
	import LevelSlabsTable from '#lib/components/profile/level/LevelSlabsTable.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { ChevronLeft, Loader2, RefreshCw } from '@lucide/svelte';

	let isLoading = $state(true);
	let errorMsg = $state('');
	let activeTrack = $state<'rich' | 'charm'>('rich');

	let username = $state('VibeLive User');
	let avatarUrl = $state('');
	let frameId = $state('');

	let richProgress = $state<LevelTrackProgress | null>(null);
	let charmProgress = $state<LevelTrackProgress | null>(null);

	let richTierIndex = $state(1);
	let charmTierIndex = $state(1);
	let initializedTierSelection = false;

	let stopUserListener: Unsubscribe | null = null;

	let currentProgress = $derived(activeTrack === 'charm' ? charmProgress : richProgress);
	let selectedTierIndex = $derived(activeTrack === 'charm' ? charmTierIndex : richTierIndex);
	let activeTier = $derived(
		currentProgress?.tiers[selectedTierIndex] ?? currentProgress?.tiers[0] ?? null
	);

	function cleanupListener() {
		if (stopUserListener) {
			stopUserListener();
			stopUserListener = null;
		}
	}

	async function forceLogout(suspended = false) {
		cleanupListener();
		await logoutUser();
		await goto(suspended ? '/login?suspended=1' : '/login', { replace: true });
	}

	function findTierIndexForLevel(progress: LevelTrackProgress): number {
		if (progress.level === 0 && progress.tiers.length > 1) {
			return 1;
		}
		const idx = progress.tiers.findIndex(
			(t) => progress.level >= t.minLevel && progress.level <= t.maxLevel
		);
		return idx >= 0 ? idx : 0;
	}

	async function syncAuthoritativeLevels(force = true) {
		const details = await fetchUserLevelDetails(force);
		if (details.rich) richProgress = details.rich;
		if (details.charm) charmProgress = details.charm;

		if (!initializedTierSelection && details.rich && details.charm) {
			richTierIndex = findTierIndexForLevel(details.rich);
			charmTierIndex = findTierIndexForLevel(details.charm);
			initializedTierSelection = true;
		}
	}

	async function initLevelPage(uid: string) {
		isLoading = true;
		errorMsg = '';
		cleanupListener();

		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(`${PUBLIC_API_BASE_URL}/auth/session`, {
				headers: { Authorization: `Bearer ${idToken}` }
			});

			const data = await res.json().catch(() => ({}));
			if (res.status === 403 && data?.code === 'ACCOUNT_SUSPENDED') {
				await forceLogout(true);
				return;
			}
			if (res.status === 401 || res.status === 403) {
				await forceLogout(false);
				return;
			}
			if (!res.ok || !data?.verified) {
				throw new Error(data.error || 'Unable to verify session.');
			}

			await syncAuthoritativeLevels(true);

			stopUserListener = onSnapshot(
				doc(db, 'users', uid),
				async (snap) => {
					if (!snap.exists()) {
						await forceLogout(false);
						return;
					}
					const d = snap.data();
					if (d.isBlocked === true || d.isActive === false) {
						await forceLogout(true);
						return;
					}

					username = String(d.username ?? 'VibeLive User');
					avatarUrl = String(d.avatarUrl ?? '');
					frameId = String(d.frameId ?? '');

					const liveSent = Number(d.totalSentCoins ?? 0);
					const liveReceived = Number(d.totalReceivedCoins ?? 0);

					if (
						isLoading &&
						String(d.gender ?? '').toLowerCase() === 'female' &&
						liveReceived >= liveSent
					) {
						activeTrack = 'charm';
					}

					if (
						(richProgress && richProgress.totalCoins !== liveSent) ||
						(charmProgress && charmProgress.totalCoins !== liveReceived)
					) {
						void syncAuthoritativeLevels(true);
					}

					isLoading = false;
				},
				() => {
					errorMsg = 'Unable to load level progress. Please check your connection.';
					isLoading = false;
				}
			);
		} catch (err: unknown) {
			errorMsg =
				err instanceof Error ? err.message : 'Unable to connect. Please check your internet.';
			isLoading = false;
		}
	}

	onMount(() => {
		const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
			unsubAuth();
			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}
			await initLevelPage(firebaseUser.uid);
		});

		return () => {
			unsubAuth();
			cleanupListener();
		};
	});

	function switchTrack(track: 'rich' | 'charm') {
		if (activeTrack === track) return;
		activeTrack = track;
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
	}

	function handleBack() {
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		void goto('/profile');
	}
</script>

{#if isLoading}
	<div
		class="flex h-dvh w-full items-center justify-center bg-[#f8f5fb] text-zinc-900 dark:bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] dark:text-white"
	>
		<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
	</div>
{:else}
	<div
		class="relative h-dvh w-full overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[#130209] dark:text-white"
	>
		<!-- Dynamic Tier Ambient Glow -->
		{#if activeTier}
			<div
				style="background: radial-gradient(circle at 50% 0%, {activeTier.badge.bgVia}42 0%, transparent 65%);"
				class="pointer-events-none fixed inset-x-0 top-0 h-[380px] transition-all duration-300"
			></div>
		{/if}

		<!-- Sticky Top Bar with Tap-Only Rich Level | Charm Level Switcher -->
		<header
			class="sticky top-0 z-30 border-b border-pink-200/60 bg-white/90 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 backdrop-blur-xl dark:border-white/10 dark:bg-[#18040d]/88"
		>
			<div class="mx-auto flex w-full max-w-[460px] items-center justify-between gap-3">
				<button
					type="button"
					onclick={handleBack}
					aria-label="Back to My Account"
					class="flex h-10 w-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-pink-50 text-zinc-800 transition hover:bg-pink-100 active:scale-90 dark:bg-white/10 dark:text-white"
				>
					<ChevronLeft class="h-5 w-5 stroke-[2.4]" />
				</button>

				<!-- Tap-Only Pill Switcher -->
				<div
					role="tablist"
					aria-label="Level Track Switcher"
					class="grid flex-1 grid-cols-2 rounded-full border border-pink-200/80 bg-pink-50/80 p-1 dark:border-white/12 dark:bg-white/8"
				>
					<button
						type="button"
						role="tab"
						aria-selected={activeTrack === 'rich'}
						onclick={() => switchTrack('rich')}
						class="cursor-pointer touch-manipulation rounded-full py-1.5 text-xs font-extrabold transition-all {activeTrack ===
						'rich'
							? 'bg-gradient-to-r from-[#1D4ED8] to-[#0284C7] text-white shadow-sm'
							: 'text-zinc-600 dark:text-pink-100/70'}"
					>
						Rich Level
					</button>

					<button
						type="button"
						role="tab"
						aria-selected={activeTrack === 'charm'}
						onclick={() => switchTrack('charm')}
						class="cursor-pointer touch-manipulation rounded-full py-1.5 text-xs font-extrabold transition-all {activeTrack ===
						'charm'
							? 'bg-gradient-to-r from-[#ff2e93] to-[#9333EA] text-white shadow-sm'
							: 'text-zinc-600 dark:text-pink-100/70'}"
					>
						Charm Level
					</button>
				</div>

				<div class="w-10 shrink-0"></div>
			</div>
		</header>

		<!-- Scrollable Body -->
		<main
			class="relative z-10 mx-auto flex w-full max-w-[460px] flex-col gap-4 px-4 pt-2 pb-[max(2.5rem,env(safe-area-inset-bottom))]"
		>
			{#if errorMsg && !currentProgress}
				<div
					class="rounded-[24px] border border-rose-300/60 bg-white p-6 text-center shadow-lg dark:border-rose-400/30 dark:bg-[#230613]"
				>
					<p class="text-xs font-medium text-rose-600 dark:text-rose-200">{errorMsg}</p>
					<button
						type="button"
						onclick={() => auth.currentUser && initLevelPage(auth.currentUser.uid)}
						class="mt-4 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-5 text-xs font-bold text-white uppercase shadow-md active:scale-95"
					>
						<RefreshCw class="h-3.5 w-3.5" />
						Retry
					</button>
				</div>
			{:else if currentProgress && activeTier}
				<!-- 1. Swipeable Hero Gem Emblem & Synced Bottom Tier Strip -->
				{#key activeTrack}
					{#if activeTrack === 'charm'}
						<TierShowcaseArc
							tiers={currentProgress.tiers}
							bind:selectedIndex={charmTierIndex}
							userLevel={currentProgress.level}
						/>
					{:else}
						<TierShowcaseArc
							tiers={currentProgress.tiers}
							bind:selectedIndex={richTierIndex}
							userLevel={currentProgress.level}
						/>
					{/if}
				{/key}

				<!-- 2. Live User Progress Card -->
				<LevelProgressCard
					progress={currentProgress}
					{username}
					{avatarUrl}
					{frameId}
				/>

				<!-- 3. Selected Tier Identity & Room Entry Banner Preview -->
				<TierIdentityPreview
					tier={activeTier}
					kind={activeTrack}
					{username}
					{avatarUrl}
				/>

				<!-- 4. Filterable 1-55 Level Slabs Table -->
				<LevelSlabsTable
					slabs={currentProgress.slabs}
					selectedTier={activeTier}
					kind={activeTrack}
					userLevel={currentProgress.level}
				/>
			{/if}
		</main>
	</div>
{/if}
