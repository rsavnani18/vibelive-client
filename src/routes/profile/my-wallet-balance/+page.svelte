<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { apiFetch } from '#lib/apiConfig';
	import { auth, db } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import { onAuthStateChanged } from 'firebase/auth';
	import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import {
		ArrowLeftRight,
		ChevronLeft,
		ChevronRight,
		Flame,
		Gem,
		Gift,
		Loader2,
		RefreshCw,
		ShieldCheck,
		Sparkles,
		Trophy
	} from '@lucide/svelte';

	interface DiamondLedgerItem {
		id: string;
		direction: 'credit' | 'debit';
		type: string;
		title: string;
		subtitle: string;
		amount: number;
		balanceAfter: number;
		meta?: Record<string, string>;
		createdAt: string;
	}

	const filterTabs = [
		{ id: 'all', label: 'All' },
		{ id: 'credit', label: 'Credits (+)' },
		{ id: 'debit', label: 'Debits (-)' }
	] as const;

	let walletBalance = $state(0);
	let activeFilter = $state<'all' | 'credit' | 'debit'>('all');
	let items = $state<DiamondLedgerItem[]>([]);
	let nextCursor = $state('');
	let hasMore = $state(false);
	let isInitialLoading = $state(true);
	let isLoadingMore = $state(false);
	let errorMsg = $state('');

	let sentinelEl = $state<HTMLDivElement | null>(null);
	let stopUserListener: Unsubscribe | null = null;

	function triggerHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function formatNumber(val: number): string {
		return new Intl.NumberFormat('en-IN').format(Math.max(0, Math.floor(val || 0)));
	}

	function formatTimestamp(iso: string): string {
		if (!iso) return '';
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return '';
		return d.toLocaleString('en-IN', {
			day: '2-digit',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit',
			hour12: true
		});
	}

	function getCategoryBadge(type: string): string {
		switch (type) {
			case 'gift_sent':
				return 'Gift Sent';
			case 'party_boost':
				return 'Room Boost';
			case 'backpack_purchase':
				return 'Backpack';
			case 'game_bet':
				return 'Game Bet';
			case 'game_refund':
				return 'Refund';
			case 'admin_debit':
				return 'Adjustment';
			case 'beans_exchange':
				return 'Exchange';
			case 'game_tip':
				return 'Lucky Tip';
			case 'game_win':
				return 'Game Win';
			case 'reward_credit':
				return 'Reward';
			case 'admin_credit':
				return 'Admin Credit';
			case 'seller_credit':
				return 'Official Seller';
			default:
				return 'Wallet';
		}
	}

	function cleanupListener() {
		if (stopUserListener) {
			stopUserListener();
			stopUserListener = null;
		}
	}

	async function fetchLedgerChunk(reset = false) {
		if (reset) {
			isInitialLoading = true;
			errorMsg = '';
		} else {
			if (isLoadingMore || !hasMore || !nextCursor) return;
			isLoadingMore = true;
		}

		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		try {
			const idToken = await currentUser.getIdToken();
			const params = new URLSearchParams({
				filter: activeFilter,
				limit: '20'
			});
			if (!reset && nextCursor) {
				params.set('cursor', nextCursor);
			}

			const res = await apiFetch(`/wallet/diamonds/ledger?${params.toString()}`, {
				headers: {
					Authorization: `Bearer ${idToken}`
				}
			});

			const data = await res.json().catch(() => ({}));
			if (res.status === 403 && data?.code === 'ACCOUNT_SUSPENDED') {
				cleanupListener();
				await logoutUser();
				await goto('/login?suspended=1', { replace: true });
				return;
			}
			if (res.status === 401 || res.status === 403) {
				cleanupListener();
				await logoutUser();
				await goto('/login', { replace: true });
				return;
			}
			if (!res.ok) {
				throw new Error(data.error || 'Unable to load diamond ledger.');
			}

			if (typeof data.walletBalance === 'number') {
				walletBalance = data.walletBalance;
			}

			const incoming: DiamondLedgerItem[] = Array.isArray(data.items) ? data.items : [];
			if (reset) {
				items = incoming;
			} else {
				const existingIds = new Set(items.map((i) => i.id));
				const uniqueNew = incoming.filter((i) => !existingIds.has(i.id));
				items = [...items, ...uniqueNew];
			}

			nextCursor = typeof data.nextCursor === 'string' ? data.nextCursor : '';
			hasMore = Boolean(data.hasMore && nextCursor);
		} catch (err: unknown) {
			errorMsg = err instanceof Error ? err.message : 'Unable to load wallet ledger.';
		} finally {
			isInitialLoading = false;
			isLoadingMore = false;
		}
	}

	onMount(() => {
		const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
			unsubAuth();
			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}

			stopUserListener = onSnapshot(doc(db, 'users', firebaseUser.uid), (snap) => {
				if (snap.exists()) {
					const d = snap.data();
					walletBalance = Number(d.walletBalance ?? 0);
				}
			});

			await fetchLedgerChunk(true);
		});

		return () => {
			unsubAuth();
			cleanupListener();
		};
	});

	$effect(() => {
		const el = sentinelEl;
		if (!el || !hasMore || isInitialLoading) return;

		const observer = new IntersectionObserver(
			(entries) => {
				if (entries[0]?.isIntersecting && hasMore && !isLoadingMore) {
					void fetchLedgerChunk(false);
				}
			},
			{ rootMargin: '180px' }
		);

		observer.observe(el);
		return () => observer.disconnect();
	});

	function selectFilter(next: 'all' | 'credit' | 'debit') {
		if (activeFilter === next) return;
		activeFilter = next;
		nextCursor = '';
		hasMore = false;
		triggerHaptic(ImpactStyle.Light);
		void fetchLedgerChunk(true);
	}

	function handleBack() {
		triggerHaptic(ImpactStyle.Light);
		void goto('/profile');
	}

	function handleOpenBeansExchange() {
		triggerHaptic(ImpactStyle.Light);
		void goto('/profile/my-earnings-balance');
	}
</script>

<div
	class="relative h-dvh w-full overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
>
	<!-- Sticky Header -->
	<header
		class="sticky top-0 z-30 border-b border-pink-200/70 bg-white/95 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#220512]/92"
	>
		<div class="mx-auto flex w-full max-w-[460px] items-center justify-between">
			<button
				type="button"
				onclick={handleBack}
				aria-label="Back to My Account"
				class="flex h-10 w-10 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-pink-50 text-zinc-800 transition hover:bg-pink-100 active:scale-90 dark:bg-white/10 dark:text-white"
			>
				<ChevronLeft class="h-5 w-5 stroke-[2.4]" />
			</button>

			<h1 class="text-base font-extrabold tracking-tight text-zinc-900 dark:text-white">
				Diamonds Wallet
			</h1>

			<div class="h-10 w-10"></div>
		</div>
	</header>

	<main
		class="mx-auto flex w-full max-w-[460px] flex-col gap-4 px-4 pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]"
	>
		<!-- Hero Diamond Balance Card -->
		<section
			class="relative overflow-hidden rounded-[28px] border border-amber-300/50 bg-gradient-to-br from-amber-500 via-orange-500 to-[#ff2e93] p-5 text-white shadow-[0_16px_38px_rgba(245,158,11,0.3)]"
		>
			<div
				class="pointer-events-none absolute -top-10 -right-10 h-36 w-36 rounded-full bg-white/15 blur-xl"
			></div>

			<div class="relative z-10 flex items-center gap-2">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm"
				>
					<Gem class="h-5 w-5 text-amber-100" />
				</span>
				<span class="text-xs font-bold tracking-wider text-amber-50 uppercase">
					Available Diamonds
				</span>
			</div>

			<p class="relative z-10 mt-3 text-3xl font-black tracking-tight text-white">
				{formatNumber(walletBalance)}
			</p>

			<button
				type="button"
				onclick={handleOpenBeansExchange}
				class="relative z-10 mt-4 flex w-full cursor-pointer touch-manipulation items-center justify-between rounded-2xl bg-black/22 px-3.5 py-2.5 text-left backdrop-blur-md transition hover:bg-black/30 active:scale-[0.99]"
			>
				<span class="inline-flex items-center gap-2 text-xs font-bold text-white">
					<ArrowLeftRight class="h-4 w-4 text-amber-200" />
					<span>Get Diamonds via Beans Exchange</span>
				</span>
				<ChevronRight class="h-4 w-4 text-white/80" />
			</button>
		</section>

		<!-- Ledger Filter Pills (All | Credits | Debits) -->
		<div
			role="tablist"
			aria-label="Diamonds ledger filters"
			class="grid grid-cols-3 rounded-full border border-pink-200/75 bg-white/90 p-1 shadow-2xs dark:border-white/10 dark:bg-[#230613]/90"
		>
			{#each filterTabs as tab (tab.id)}
				{@const active = activeFilter === tab.id}
				<button
					type="button"
					role="tab"
					aria-selected={active}
					onclick={() => selectFilter(tab.id)}
					class="cursor-pointer touch-manipulation rounded-full py-1.5 text-xs font-extrabold transition-all {active
						? 'bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] text-white shadow-sm'
						: 'text-zinc-500 hover:text-zinc-800 dark:text-pink-200/65 dark:hover:text-white'}"
				>
					{tab.label}
				</button>
			{/each}
		</div>

		<!-- Universal Diamonds Ledger List -->
		<section class="space-y-2.5">
			<div class="flex items-center justify-between px-1">
				<h2
					class="text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/50"
				>
					Diamonds Ledger
				</h2>
			</div>

			{#if isInitialLoading}
				<div class="flex items-center justify-center py-16">
					<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
				</div>
			{:else if errorMsg && items.length === 0}
				<div
					class="rounded-[26px] border border-rose-300/60 bg-white/95 p-6 text-center shadow-lg dark:border-rose-400/30 dark:bg-[#230613]"
				>
					<p class="text-xs font-medium text-rose-600 dark:text-rose-200">{errorMsg}</p>
					<button
						type="button"
						onclick={() => fetchLedgerChunk(true)}
						class="mt-4 inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-5 text-xs font-bold text-white uppercase shadow-md active:scale-95"
					>
						<RefreshCw class="h-3.5 w-3.5" />
						Retry
					</button>
				</div>
			{:else if items.length === 0}
				<div
					class="flex flex-col items-center rounded-[26px] border border-pink-200/70 bg-white/95 px-6 py-12 text-center shadow-[0_12px_32px_rgba(255,46,147,0.06)] dark:border-pink-300/15 dark:bg-[#230613]/85"
				>
					<div
						class="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-500 dark:text-amber-300"
					>
						<Gem class="h-7 w-7" />
					</div>
					<h3 class="mt-3.5 text-sm font-extrabold text-zinc-900 dark:text-white">
						No diamond transactions yet
					</h3>
					<p class="mt-1 max-w-[260px] text-xs leading-relaxed text-zinc-500 dark:text-pink-200/55">
						Beans exchanges, gifts sent, 24h party room boosts, game bets/wins, and rewards will
						appear here.
					</p>
				</div>
			{:else}
				<div class="space-y-2.5">
					{#each items as entry (entry.id)}
						{@const isCredit = entry.direction === 'credit'}
						<div
							class="flex items-center justify-between gap-3 rounded-[22px] border border-pink-200/70 bg-white/95 p-3.5 shadow-[0_8px_24px_rgba(255,46,147,0.06)] backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#230613]/92"
						>
							<div class="flex min-w-0 flex-1 items-center gap-3">
								<div
									class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl {isCredit
										? 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300'
										: 'bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300'}"
								>
									{#if entry.type === 'gift_sent'}
										<Gift class="h-5 w-5" />
									{:else if entry.type === 'party_boost'}
										<Flame class="h-5 w-5" />
									{:else if entry.type === 'beans_exchange'}
										<ArrowLeftRight class="h-5 w-5" />
									{:else if entry.type === 'game_refund'}
										<RefreshCw class="h-5 w-5" />
									{:else if entry.type === 'game_win' || entry.type === 'game_tip' || entry.type === 'game_bet'}
										<Trophy class="h-5 w-5" />
									{:else if entry.type === 'reward_credit'}
										<Sparkles class="h-5 w-5" />
									{:else if entry.type === 'admin_credit' || entry.type === 'admin_debit'}
										<ShieldCheck class="h-5 w-5" />
									{:else}
										<Gem class="h-5 w-5" />
									{/if}
								</div>

								<div class="min-w-0 flex-1">
									<div class="flex items-center gap-1.5">
										<p class="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
											{entry.title}
										</p>
										<span
											class="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[9px] font-bold text-zinc-500 dark:bg-white/10 dark:text-pink-200/70"
										>
											{getCategoryBadge(entry.type)}
										</span>
									</div>

									{#if entry.subtitle}
										<p
											class="mt-0.5 truncate text-[11px] font-medium text-zinc-500 dark:text-pink-200/65"
										>
											{entry.subtitle}
										</p>
									{/if}

									<p class="mt-0.5 text-[10px] font-medium text-zinc-400 dark:text-pink-200/40">
										{formatTimestamp(entry.createdAt)} &bull; Bal: {formatNumber(entry.balanceAfter)}
									</p>
								</div>
							</div>

							<div class="shrink-0 text-right">
								<p
									class="font-mono text-sm font-black {isCredit
										? 'text-emerald-600 dark:text-emerald-400'
										: 'text-rose-600 dark:text-rose-400'}"
								>
									{isCredit ? '+' : '-'}{formatNumber(entry.amount)}
								</p>
								<span class="text-[10px] font-semibold text-zinc-400 dark:text-pink-200/45">
									Diamonds
								</span>
							</div>
						</div>
					{/each}
				</div>

				<!-- Infinite Scroll Sentinel -->
				<div bind:this={sentinelEl} class="flex flex-col items-center justify-center py-4">
					{#if isLoadingMore}
						<Loader2 class="h-5 w-5 animate-spin text-[#ff2e93]" />
					{:else if !hasMore}
						<p class="text-[11px] font-medium text-zinc-400 dark:text-pink-200/40">
							End of diamonds ledger
						</p>
					{/if}
				</div>
			{/if}
		</section>
	</main>
</div>
