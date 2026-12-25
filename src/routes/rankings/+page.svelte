<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { auth } from '#lib/firebase';
	import {
		fetchDailyWagerLeaderboard,
		formatRaceDiamonds,
		getIstDateKey,
		type DailyWagerLeaderboardEntry
	} from '#lib/carRace';
	import { onAuthStateChanged } from 'firebase/auth';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { ArrowLeft, Gem, Loader2, RefreshCw, Trophy, UserRound } from '@lucide/svelte';

	type RankTab = 'today' | 'yesterday';

	interface TabCache {
		dateKey: string;
		entries: DailyWagerLeaderboardEntry[];
		me: DailyWagerLeaderboardEntry | null;
		loaded: boolean;
		loading: boolean;
		error: string;
	}

	function emptyCache(dateKey: string): TabCache {
		return { dateKey, entries: [], me: null, loaded: false, loading: false, error: '' };
	}

	let isCheckingAuth = $state(true);
	let myUid = $state('');
	let activeTab = $state<RankTab>('today');
	let tabData = $state<Record<RankTab, TabCache>>({
		today: emptyCache(getIstDateKey(0)),
		yesterday: emptyCache(getIstDateKey(-1))
	});

	let current = $derived(tabData[activeTab]);

	function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function handleBack() {
		tapHaptic();
		void goto('/home', { replace: true });
	}

	function openProfile(row: DailyWagerLeaderboardEntry) {
		tapHaptic();
		if (myUid && row.uid === myUid) {
			void goto('/profile/my-profile');
			return;
		}
		if (row.userId) {
			void goto(`/u/${encodeURIComponent(row.userId)}`);
		}
	}

	async function loadTab(tab: RankTab, force = false) {
		const expectedDate = getIstDateKey(tab === 'today' ? 0 : -1);
		const prev = tabData[tab];
		if (!force && prev.loaded && prev.dateKey === expectedDate) return;
		if (prev.loading) return;

		tabData[tab] = {
			...prev,
			dateKey: expectedDate,
			loading: true,
			error: ''
		};

		try {
			const res = await fetchDailyWagerLeaderboard(50, expectedDate);
			tabData[tab] = {
				dateKey: res.dateKey || expectedDate,
				entries: res.entries,
				me: res.me,
				loaded: true,
				loading: false,
				error: ''
			};
		} catch (err: unknown) {
			tabData[tab] = {
				...tabData[tab],
				loading: false,
				error: err instanceof Error ? err.message : 'Unable to load daily ranking.'
			};
		}
	}

	function selectTab(tab: RankTab) {
		if (activeTab === tab) return;
		tapHaptic();
		activeTab = tab;
		void loadTab(tab, false);
	}

	onMount(() => {
		const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
			unsub();
			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}
			myUid = firebaseUser.uid;
			isCheckingAuth = false;
			void loadTab('today', true);
		});
		return () => unsub();
	});
</script>

{#if isCheckingAuth}
	<div
		class="flex h-dvh w-full items-center justify-center bg-[#f8f5fb] text-zinc-900 dark:bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] dark:text-white"
	>
		<Loader2 class="h-6 w-6 animate-spin text-amber-500" />
	</div>
{:else}
	<div
		class="relative flex min-h-dvh w-full flex-col overflow-x-hidden bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
	>
		<!-- Sticky Top Header -->
		<header
			class="sticky top-0 z-30 border-b border-pink-200/70 bg-white/95 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#220512]/92"
		>
			<div class="mx-auto flex w-full max-w-[480px] flex-col gap-3">
				<div class="flex items-center justify-between gap-2">
					<button
						type="button"
						onclick={handleBack}
						aria-label="Go back"
						class="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-pink-50 text-zinc-800 transition hover:bg-pink-100 active:scale-90 dark:border dark:border-pink-300/15 dark:bg-white/10 dark:text-white"
					>
						<ArrowLeft class="h-5 w-5 stroke-[2.3]" />
					</button>

					<div class="flex min-w-0 items-center gap-1.5">
						<Trophy class="h-5 w-5 shrink-0 text-amber-500 dark:text-[#ffd34d]" strokeWidth={2.4} />
						<h1 class="truncate text-base font-extrabold tracking-tight">Daily Car Race</h1>
					</div>

					<span class="h-10 w-10 shrink-0"></span>
				</div>

				<!-- Side-by-Side TODAY / YESTERDAY Tabs -->
				<div
					role="tablist"
					aria-label="Daily ranking period"
					class="grid grid-cols-2 gap-1.5 rounded-2xl border border-pink-200/75 bg-pink-50/70 p-1 dark:border-pink-300/15 dark:bg-[#32091b]/80"
				>
					<button
						type="button"
						role="tab"
						aria-selected={activeTab === 'today'}
						onclick={() => selectTab('today')}
						class="flex h-9 cursor-pointer items-center justify-center rounded-xl text-xs font-black tracking-wider uppercase transition-all active:scale-[0.98] {activeTab ===
						'today'
							? 'bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#f59e0b] text-white shadow-[0_6px_16px_rgba(255,46,147,0.3)]'
							: 'text-zinc-500 hover:text-zinc-800 dark:text-pink-200/60 dark:hover:text-white'}"
					>
						Today
					</button>

					<button
						type="button"
						role="tab"
						aria-selected={activeTab === 'yesterday'}
						onclick={() => selectTab('yesterday')}
						class="flex h-9 cursor-pointer items-center justify-center rounded-xl text-xs font-black tracking-wider uppercase transition-all active:scale-[0.98] {activeTab ===
						'yesterday'
							? 'bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#f59e0b] text-white shadow-[0_6px_16px_rgba(255,46,147,0.3)]'
							: 'text-zinc-500 hover:text-zinc-800 dark:text-pink-200/60 dark:hover:text-white'}"
					>
						Yesterday
					</button>
				</div>
			</div>
		</header>

		<!-- Main Body -->
		<main
			class="mx-auto flex w-full max-w-[480px] flex-1 flex-col gap-3 px-4 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))]"
		>
			<!-- Pinned Current User Summary -->
			{#if current.me}
				<button
					type="button"
					onclick={() => current.me && openProfile(current.me)}
					class="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-2xl border border-amber-300/80 bg-gradient-to-r from-amber-50 via-yellow-50/90 to-pink-50 px-3.5 py-2.5 text-left shadow-sm transition active:scale-[0.99] dark:border-amber-300/40 dark:from-[#ff2e93]/18 dark:to-amber-500/18"
				>
					<div class="flex min-w-0 items-center gap-2.5">
						<span
							class="w-7 text-center text-xs font-black text-amber-600 tabular-nums dark:text-[#ffd34d]"
						>
							#{current.me.rank}
						</span>
						<div
							class="h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 border-amber-400/80 bg-pink-100 dark:bg-[#2b0918]"
						>
							{#if current.me.avatarUrl}
								<img
									src={current.me.avatarUrl}
									alt=""
									draggable="false"
									class="h-full w-full object-cover"
								/>
							{:else}
								<div class="flex h-full w-full items-center justify-center">
									<UserRound class="h-4 w-4 text-zinc-400 dark:text-pink-200/70" />
								</div>
							{/if}
						</div>
						<div class="min-w-0">
							<div class="flex items-center gap-1.5">
								<p class="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
									{current.me.username}
								</p>
								<span
									class="shrink-0 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-1.5 py-[1px] text-[9px] font-black text-[#2a0a18]"
								>
									Lv.{current.me.richLevel}
								</span>
							</div>
							<p
								class="mt-0.5 text-[10px] font-semibold text-zinc-500 tabular-nums dark:text-pink-200/65"
							>
								You • {current.me.betsCount} {current.me.betsCount === 1 ? 'bet' : 'bets'}
							</p>
						</div>
					</div>
					<div class="shrink-0 text-right">
						<p
							class="inline-flex items-center gap-1 text-xs font-black text-amber-600 tabular-nums dark:text-[#ffd34d]"
						>
							<Gem class="h-3.5 w-3.5" />
							<span>{formatRaceDiamonds(current.me.totalWagered)}</span>
						</p>
					</div>
				</button>
			{/if}

			{#if current.loading && !current.loaded}
				<div
					class="flex flex-col items-center justify-center gap-2 py-16 text-zinc-500 dark:text-pink-200/70"
				>
					<Loader2 class="h-6 w-6 animate-spin text-amber-500" />
					<p class="text-xs font-semibold">
						Loading {activeTab === 'today' ? "today's" : "yesterday's"} ranking...
					</p>
				</div>
			{:else if current.error && current.entries.length === 0}
				<div
					class="rounded-[24px] border border-rose-300/60 bg-white/95 p-6 text-center shadow-sm dark:border-rose-400/30 dark:bg-[#230613]/90"
				>
					<p class="text-xs font-semibold text-rose-600 dark:text-rose-200">{current.error}</p>
					<button
						type="button"
						onclick={() => void loadTab(activeTab, true)}
						class="mt-3 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-4 text-xs font-bold text-white active:scale-95"
					>
						<RefreshCw class="h-3.5 w-3.5" />
						Retry
					</button>
				</div>
			{:else if current.entries.length === 0}
				<div
					class="flex flex-col items-center rounded-[26px] border border-pink-200/70 bg-white/95 px-6 py-12 text-center shadow-sm dark:border-pink-300/15 dark:bg-[#230613]/85"
				>
					<Trophy class="h-9 w-9 text-amber-400/80" />
					<p class="mt-3 text-sm font-extrabold text-zinc-900 dark:text-white">
						No Car Race activity {activeTab === 'today' ? 'today' : 'yesterday'}
					</p>
					<p class="mt-1 text-xs text-zinc-500 dark:text-pink-200/60">
						Play Vibe Race to appear here.
					</p>
				</div>
			{:else}
				<div class="space-y-2">
					{#each current.entries as row (row.uid)}
						<button
							type="button"
							onclick={() => openProfile(row)}
							class="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-2xl border border-pink-200/75 bg-white/95 px-3 py-2.5 text-left shadow-[0_6px_18px_rgba(255,46,147,0.06)] transition hover:border-amber-300/70 active:scale-[0.99] dark:border-pink-300/15 dark:bg-[#230613]/90"
						>
							<div class="flex min-w-0 items-center gap-2.5">
								<span
									class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black tabular-nums {row.rank ===
									1
										? 'bg-gradient-to-br from-yellow-300 to-amber-500 text-[#3d1600] shadow-sm'
										: row.rank === 2
											? 'bg-gradient-to-br from-zinc-100 to-zinc-300 text-zinc-800 shadow-sm'
											: row.rank === 3
												? 'bg-gradient-to-br from-amber-500 to-orange-700 text-white shadow-sm'
												: 'bg-pink-50 text-zinc-500 dark:bg-white/10 dark:text-pink-100/75'}"
								>
									{row.rank}
								</span>

								<div
									class="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-pink-200/80 bg-pink-50 dark:border-white/20 dark:bg-[#32091b]"
								>
									{#if row.avatarUrl}
										<img
											src={row.avatarUrl}
											alt=""
											draggable="false"
											class="h-full w-full object-cover"
										/>
									{:else}
										<div class="flex h-full w-full items-center justify-center">
											<UserRound class="h-4 w-4 text-zinc-400 dark:text-pink-200/70" />
										</div>
									{/if}
								</div>

								<div class="min-w-0">
									<div class="flex items-center gap-1.5">
										<p class="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
											{row.username}
										</p>
										<span
											class="shrink-0 rounded-full bg-gradient-to-r from-[#ff2e93] to-[#a855f7] px-1.5 py-[1px] text-[9px] font-black text-white"
										>
											Lv.{row.richLevel}
										</span>
									</div>
									<p
										class="mt-0.5 text-[10px] font-semibold text-zinc-500 tabular-nums dark:text-pink-200/55"
									>
										{#if row.userId}ID {row.userId} • {/if}{row.betsCount}
										{row.betsCount === 1 ? 'bet' : 'bets'}
									</p>
								</div>
							</div>

							<div class="shrink-0 text-right">
								<p
									class="inline-flex items-center gap-1 text-xs font-black text-amber-600 tabular-nums dark:text-[#ffd34d]"
								>
									<Gem class="h-3.5 w-3.5" />
									<span>{formatRaceDiamonds(row.totalWagered)}</span>
								</p>
							</div>
						</button>
					{/each}
				</div>
			{/if}
		</main>
	</div>
{/if}
