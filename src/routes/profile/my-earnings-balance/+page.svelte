<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth, db } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import { onAuthStateChanged } from 'firebase/auth';
	import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import {
		ArrowLeftRight,
		Check,
		ChevronLeft,
		Coins,
		Gem,
		Gift,
		Loader2,
		RefreshCw,
		Sparkles,
		X
	} from '@lucide/svelte';

	interface ExchangePackage {
		id: string;
		beansCost: number;
		diamondsCredited: number;
		bonusDiamonds: number;
		tag?: string;
	}

	interface BeanLedgerItem {
		id: string;
		direction: 'credit' | 'debit';
		type: string;
		title: string;
		subtitle: string;
		amount: number;
		balanceAfter: number;
		createdAt: string;
	}

	const DEFAULT_PACKAGES: ExchangePackage[] = [
		{ id: 'pack_5k', beansCost: 5000, diamondsCredited: 1000, bonusDiamonds: 0, tag: 'Min Pack' },
		{ id: 'pack_10k', beansCost: 10000, diamondsCredited: 2200, bonusDiamonds: 200, tag: '+200 Bonus' },
		{ id: 'pack_25k', beansCost: 25000, diamondsCredited: 6000, bonusDiamonds: 1000, tag: '+1K Bonus' },
		{ id: 'pack_50k', beansCost: 50000, diamondsCredited: 13000, bonusDiamonds: 3000, tag: 'Popular' },
		{ id: 'pack_75k', beansCost: 75000, diamondsCredited: 21000, bonusDiamonds: 6000, tag: '+6K Bonus' },
		{ id: 'pack_100k', beansCost: 100000, diamondsCredited: 30000, bonusDiamonds: 10000, tag: 'Best Value' }
	];

	const filterTabs = [
		{ id: 'all', label: 'All' },
		{ id: 'credit', label: 'Received (+)' },
		{ id: 'debit', label: 'Exchanged (-)' }
	] as const;

	let earningsBalance = $state(0);
	let walletBalance = $state(0);
	let packages = $state<ExchangePackage[]>(DEFAULT_PACKAGES);

	let selectedPack = $state<ExchangePackage | null>(null);
	let isExchanging = $state(false);
	let toastMsg = $state('');
	let toastType = $state<'success' | 'error'>('success');

	let activeFilter = $state<'all' | 'credit' | 'debit'>('all');
	let items = $state<BeanLedgerItem[]>([]);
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

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {});
	}

	function showToast(msg: string, type: 'success' | 'error' = 'success') {
		toastMsg = msg;
		toastType = type;
		setTimeout(() => {
			if (toastMsg === msg) toastMsg = '';
		}, 2800);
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

	function cleanupListener() {
		if (stopUserListener) {
			stopUserListener();
			stopUserListener = null;
		}
	}

	async function fetchBeansData(reset = false) {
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

			const res = await fetch(`${PUBLIC_API_BASE_URL}/wallet/beans/ledger?${params.toString()}`, {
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
				throw new Error(data.error || `Unable to load beans ledger (${res.status}).`);
			}

			if (typeof data.earningsBalance === 'number') earningsBalance = data.earningsBalance;
			if (typeof data.walletBalance === 'number') walletBalance = data.walletBalance;
			if (Array.isArray(data.packages) && data.packages.length > 0) {
				packages = data.packages as ExchangePackage[];
			}

			const incoming: BeanLedgerItem[] = Array.isArray(data.items) ? data.items : [];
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
			errorMsg = err instanceof Error ? err.message : 'Unable to load beans ledger.';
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
					earningsBalance = Number(d.earningsBalance ?? 0);
					walletBalance = Number(d.walletBalance ?? 0);
				}
			});

			await fetchBeansData(true);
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
					void fetchBeansData(false);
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
		void fetchBeansData(true);
	}

	function handleBack() {
		triggerHaptic(ImpactStyle.Light);
		void goto('/profile');
	}

	function handleSelectPack(pkg: ExchangePackage) {
		if (earningsBalance < pkg.beansCost) {
			notifyHaptic(NotificationType.Warning);
			showToast(
				`Need ${formatNumber(pkg.beansCost - earningsBalance)} more Beans for this card`,
				'error'
			);
			return;
		}
		triggerHaptic(ImpactStyle.Light);
		selectedPack = pkg;
	}

	async function handleConfirmExchange() {
		if (!selectedPack || isExchanging) return;
		const currentUser = auth.currentUser;
		if (!currentUser) return;

		isExchanging = true;
		triggerHaptic(ImpactStyle.Medium);

		const requestId =
			typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
				? crypto.randomUUID()
				: `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(`${PUBLIC_API_BASE_URL}/wallet/beans/exchange`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({
					packageId: selectedPack.id,
					requestId
				})
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Exchange failed. Please try again.');
			}

			if (typeof data.earningsBalance === 'number') earningsBalance = data.earningsBalance;
			if (typeof data.walletBalance === 'number') walletBalance = data.walletBalance;
			if (data.beanEntry && activeFilter !== 'credit') {
				items = [data.beanEntry as BeanLedgerItem, ...items];
			}

			const credited = selectedPack.diamondsCredited;
			selectedPack = null;
			notifyHaptic(NotificationType.Success);
			showToast(`+${formatNumber(credited)} Diamonds added to your wallet!`, 'success');
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			showToast(err instanceof Error ? err.message : 'Unable to exchange Beans.', 'error');
		} finally {
			isExchanging = false;
		}
	}
</script>

<div
	class="relative h-dvh w-full overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
>
	<!-- Floating Toast -->
	{#if toastMsg}
		<div
			class="fixed top-[max(4.25rem,calc(env(safe-area-inset-top)+3.4rem))] left-1/2 z-50 -translate-x-1/2"
		>
			<div
				class="rounded-full px-4 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-xl backdrop-blur-xl {toastType ===
				'error'
					? 'bg-rose-600/95'
					: 'bg-emerald-600/95'}"
			>
				{toastMsg}
			</div>
		</div>
	{/if}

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
				Beans &amp; Exchange
			</h1>

			<div class="h-10 w-10"></div>
		</div>
	</header>

	<main
		class="mx-auto flex w-full max-w-[460px] flex-col gap-4 px-4 pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]"
	>
		<!-- Hero Beans Balance Card -->
		<section
			class="relative overflow-hidden rounded-[28px] border border-pink-300/40 bg-gradient-to-br from-[#ff2e93] via-[#e11d74] to-[#7e1248] p-5 text-white shadow-[0_16px_38px_rgba(255,46,147,0.34)]"
		>
			<div
				class="pointer-events-none absolute -top-10 -right-10 h-36 w-36 rounded-full bg-white/15 blur-xl"
			></div>

			<div class="relative z-10 flex items-center justify-between">
				<div class="flex items-center gap-2">
					<span
						class="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm"
					>
						<Coins class="h-5 w-5 text-pink-100" />
					</span>
					<span class="text-xs font-bold tracking-wider text-pink-100 uppercase">
						Available Beans
					</span>
				</div>

				<button
					type="button"
					onclick={() => {
						triggerHaptic(ImpactStyle.Light);
						void goto('/profile/my-wallet-balance');
					}}
					class="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black/25 px-3 py-1 text-[11px] font-bold text-amber-200 backdrop-blur-md active:scale-95"
				>
					<Gem class="h-3.5 w-3.5" />
					<span>{formatNumber(walletBalance)}</span>
				</button>
			</div>

			<p class="relative z-10 mt-3 text-3xl font-black tracking-tight text-white">
				{formatNumber(earningsBalance)}
			</p>
			<p class="relative z-10 mt-1 text-[11px] font-medium text-pink-100/85">
				Choose a fixed exchange card below to convert Beans into Diamonds
			</p>
		</section>

		<!-- 6 Fixed Exchange Cards Grid (Min 5,000 -> Max 1,00,000 Beans) -->
		<section class="space-y-2.5">
			<div class="flex items-center justify-between px-1">
				<h2
					class="text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/50"
				>
					Fixed Exchange Cards
				</h2>
				<span class="text-[10px] font-semibold text-zinc-400 dark:text-pink-200/45">
					5,000 &ndash; 1,00,000 Beans
				</span>
			</div>

			<div class="grid grid-cols-2 gap-3">
				{#each packages as pkg (pkg.id)}
					{@const canAfford = earningsBalance >= pkg.beansCost}
					<button
						type="button"
						onclick={() => handleSelectPack(pkg)}
						class="relative flex cursor-pointer touch-manipulation flex-col items-center justify-between rounded-[24px] border p-3.5 text-center transition active:scale-[0.97] {canAfford
							? 'border-pink-200/85 bg-white/95 shadow-[0_10px_28px_rgba(255,46,147,0.09)] hover:border-[#ff2e93] dark:border-pink-300/25 dark:bg-[#230613]/95'
							: 'border-zinc-200/70 bg-white/65 opacity-65 dark:border-white/10 dark:bg-[#230613]/55'}"
					>
						{#if pkg.tag}
							<span
								class="mb-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold {pkg.bonusDiamonds >
								0
									? 'bg-amber-500/15 text-amber-600 dark:bg-amber-400/20 dark:text-amber-300'
									: 'bg-pink-500/12 text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]'}"
							>
								{#if pkg.bonusDiamonds > 0}
									<Sparkles class="h-2.5 w-2.5" />
								{/if}
								<span>{pkg.tag}</span>
							</span>
						{/if}

						<!-- Diamonds Credited -->
						<div class="flex items-center justify-center gap-1.5">
							<Gem class="h-5 w-5 text-amber-500 dark:text-amber-300" />
							<span class="text-lg font-black tracking-tight text-zinc-900 dark:text-white">
								{formatNumber(pkg.diamondsCredited)}
							</span>
						</div>
						<span class="text-[10px] font-semibold text-zinc-400 dark:text-pink-200/50">
							Diamonds
						</span>

						<!-- Beans Cost Pill -->
						<div
							class="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold {canAfford
								? 'bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#d81b6f] text-white shadow-[0_6px_16px_rgba(255,46,147,0.32)]'
								: 'bg-zinc-200/80 text-zinc-600 dark:bg-white/10 dark:text-pink-200/65'}"
						>
							<Coins class="h-3.5 w-3.5" />
							<span>{formatNumber(pkg.beansCost)} Beans</span>
						</div>
					</button>
				{/each}
			</div>
		</section>

		<!-- Beans Ledger (Received Gifts + Exchange Debits Only) -->
		<section class="space-y-2.5 pt-1">
			<div class="flex items-center justify-between px-1">
				<h2
					class="text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/50"
				>
					Beans Ledger
				</h2>
			</div>

			<div
				role="tablist"
				aria-label="Beans ledger filters"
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

			{#if isInitialLoading}
				<div class="flex items-center justify-center py-14">
					<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
				</div>
			{:else if errorMsg && items.length === 0}
				<div
					class="rounded-[26px] border border-rose-300/60 bg-white/95 p-6 text-center shadow-lg dark:border-rose-400/30 dark:bg-[#230613]"
				>
					<p class="text-xs font-medium text-rose-600 dark:text-rose-200">{errorMsg}</p>
					<button
						type="button"
						onclick={() => fetchBeansData(true)}
						class="mt-4 inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-5 text-xs font-bold text-white uppercase shadow-md active:scale-95"
					>
						<RefreshCw class="h-3.5 w-3.5" />
						Retry
					</button>
				</div>
			{:else if items.length === 0}
				<div
					class="flex flex-col items-center rounded-[26px] border border-pink-200/70 bg-white/95 px-6 py-10 text-center shadow-[0_12px_32px_rgba(255,46,147,0.06)] dark:border-pink-300/15 dark:bg-[#230613]/85"
				>
					<div
						class="flex h-13 w-13 items-center justify-center rounded-2xl bg-pink-500/12 text-[#ff2e93] dark:text-[#ff5ca8]"
					>
						<Coins class="h-6 w-6" />
					</div>
					<h3 class="mt-3 text-sm font-extrabold text-zinc-900 dark:text-white">
						No beans transactions yet
					</h3>
					<p class="mt-1 max-w-[260px] text-xs leading-relaxed text-zinc-500 dark:text-pink-200/55">
						Beans received from gifts and deductions from exchanges will appear here.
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
										: 'bg-pink-500/12 text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]'}"
								>
									{#if isCredit}
										<Gift class="h-5 w-5" />
									{:else}
										<ArrowLeftRight class="h-5 w-5" />
									{/if}
								</div>

								<div class="min-w-0 flex-1">
									<p class="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
										{entry.title}
									</p>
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
									Beans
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
							End of beans ledger
						</p>
					{/if}
				</div>
			{/if}
		</section>
	</main>
</div>

<!-- Confirm Fixed-Pack Exchange Modal -->
{#if selectedPack}
	<div
		role="dialog"
		aria-modal="true"
		class="fixed inset-0 z-[100] flex items-center justify-center p-5 select-none"
	>
		<button
			type="button"
			aria-label="Close exchange dialog"
			disabled={isExchanging}
			onclick={() => (selectedPack = null)}
			class="absolute inset-0 bg-black/70 backdrop-blur-md"
		></button>

		<div
			class="relative z-10 w-full max-w-[350px] rounded-[28px] border border-pink-200/80 bg-white p-6 text-center text-zinc-900 shadow-2xl dark:border-pink-400/25 dark:bg-[#230613] dark:text-white"
		>
			<button
				type="button"
				disabled={isExchanging}
				onclick={() => (selectedPack = null)}
				aria-label="Close"
				class="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-white/10 dark:text-pink-200"
			>
				<X class="h-4 w-4" />
			</button>

			<div
				class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500/15 to-amber-500/15 text-[#ff2e93]"
			>
				<ArrowLeftRight class="h-6 w-6" />
			</div>

			<h3 class="mt-3.5 text-base font-extrabold">Confirm Beans Exchange</h3>
			<p class="mt-1 text-xs text-zinc-500 dark:text-pink-200/65">
				Exchange your Beans instantly for Diamonds.
			</p>

			<div
				class="mt-4 flex items-center justify-between rounded-2xl border border-pink-100 bg-pink-50/60 px-4 py-3.5 dark:border-pink-300/15 dark:bg-[#360b1e]/80"
			>
				<div class="text-left">
					<p
						class="text-[10px] font-bold tracking-wider text-zinc-400 uppercase dark:text-pink-200/50"
					>
						You Spend
					</p>
					<p
						class="mt-0.5 flex items-center gap-1 text-sm font-black text-rose-600 dark:text-rose-300"
					>
						<Coins class="h-4 w-4" />
						<span>{formatNumber(selectedPack.beansCost)} Beans</span>
					</p>
				</div>

				<ArrowLeftRight class="h-4 w-4 text-zinc-400" />

				<div class="text-right">
					<p
						class="text-[10px] font-bold tracking-wider text-zinc-400 uppercase dark:text-pink-200/50"
					>
						You Receive
					</p>
					<p
						class="mt-0.5 flex items-center justify-end gap-1 text-sm font-black text-amber-600 dark:text-amber-300"
					>
						<Gem class="h-4 w-4" />
						<span>{formatNumber(selectedPack.diamondsCredited)}</span>
					</p>
				</div>
			</div>

			<div class="mt-5 grid grid-cols-2 gap-3">
				<button
					type="button"
					disabled={isExchanging}
					onclick={() => (selectedPack = null)}
					class="h-11 rounded-2xl border border-zinc-200 bg-zinc-100 text-xs font-bold text-zinc-700 dark:border-pink-300/20 dark:bg-[#360b1e] dark:text-pink-100"
				>
					Cancel
				</button>

				<button
					type="button"
					disabled={isExchanging}
					onclick={handleConfirmExchange}
					class="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#d81b6f] text-xs font-bold text-white shadow-[0_10px_24px_rgba(255,46,147,0.4)] active:scale-95 disabled:opacity-60"
				>
					{#if isExchanging}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Exchanging...</span>
					{:else}
						<Check class="h-4 w-4" />
						<span>Confirm</span>
					{/if}
				</button>
			</div>
		</div>
	</div>
{/if}
