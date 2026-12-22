<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { apiFetch } from '#lib/apiConfig';
	import { auth, db } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import type { BackendBadgeStyle } from '#lib/stores/levelBadges.svelte';
	import AvatarFrame from '#lib/components/profile/AvatarFrame.svelte';
	import LevelPill from '#lib/components/profile/LevelPill.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import {
		AlertCircle,
		ArrowUpRight,
		BadgeCheck,
		CheckCircle2,
		ChevronLeft,
		Gem,
		IdCard,
		Loader2,
		Mars,
		RefreshCw,
		Search,
		Send,
		Store,
		UserX,
		Venus,
		X
	} from '@lucide/svelte';

	interface SellerTargetUser {
		uid: string;
		userId: string;
		username: string;
		avatarUrl: string;
		gender: string;
		age: number;
		richLevel: number;
		charmLevel: number;
		levelType: 'rich' | 'charm';
		level: number;
		badgeStyle?: BackendBadgeStyle | null;
		isSelf: boolean;
	}

	interface SellerLedgerItem {
		id: string;
		direction: string;
		type: string;
		recipientUid: string;
		recipientUserId: string;
		recipientUsername: string;
		recipientAvatarUrl: string;
		recipientGender: string;
		recipientRichLevel: number;
		amount: number;
		balanceAfter: number;
		isSelfTransfer: boolean;
		createdAt: string;
	}

	const QUICK_AMOUNTS = [1_000, 5_000, 10_000, 50_000] as const;

	let sellerBalance = $state(0);
	let isAuthChecked = $state(false);
	let isInitialLoading = $state(true);

	// 9-Digit Search & Recipient Selection State
	let searchQuery = $state('');
	let isSearching = $state(false);
	let hasSearched = $state(false);
	let searchError = $state('');
	let foundUser = $state<SellerTargetUser | null>(null);
	let isTransferPanelOpen = $state(false);

	// Transfer Form & Confirmation State
	let amountInput = $state('');
	let transferError = $state('');
	let successBanner = $state('');
	let isConfirmOpen = $state(false);
	let isTransferring = $state(false);

	// Seller Ledger State
	let ledgerItems = $state<SellerLedgerItem[]>([]);
	let nextCursor = $state('');
	let hasMore = $state(false);
	let isLoadingMore = $state(false);
	let ledgerError = $state('');

	let sentinelEl = $state<HTMLDivElement | null>(null);
	let stopUserListener: Unsubscribe | null = null;

	let parsedAmount = $derived.by(() => {
		const cleaned = amountInput.replace(/\D/g, '');
		if (!cleaned) return 0;
		const num = Number(cleaned);
		return Number.isSafeInteger(num) && num > 0 ? num : 0;
	});

	let remainingAfterTransfer = $derived(Math.max(0, sellerBalance - parsedAmount));
	let canOpenConfirm = $derived(
		Boolean(foundUser) && parsedAmount > 0 && parsedAmount <= sellerBalance && !isTransferring
	);

	function triggerHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {});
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

	function createRequestId(): string {
		if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
			return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
		}
		return `stx_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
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
			ledgerError = '';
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
			const params = new URLSearchParams({ limit: '20' });
			if (!reset && nextCursor) {
				params.set('cursor', nextCursor);
			}

			const res = await apiFetch(`/seller/ledger?${params.toString()}`, {
				headers: { Authorization: `Bearer ${idToken}` }
			});
			const data = await res.json().catch(() => ({}));

			if (res.status === 403 && data?.code === 'NOT_A_SELLER') {
				cleanupListener();
				await goto('/profile', { replace: true });
				return;
			}
			if (res.status === 403 && data?.code === 'ACCOUNT_SUSPENDED') {
				cleanupListener();
				await logoutUser();
				await goto('/login?suspended=1', { replace: true });
				return;
			}
			if (res.status === 401) {
				cleanupListener();
				await logoutUser();
				await goto('/login', { replace: true });
				return;
			}
			if (!res.ok) {
				throw new Error(data.error || 'Unable to load seller ledger.');
			}

			if (typeof data.sellerBalance === 'number') {
				sellerBalance = data.sellerBalance;
			}

			const incoming: SellerLedgerItem[] = Array.isArray(data.items) ? data.items : [];
			if (reset) {
				ledgerItems = incoming;
			} else {
				const existingIds = new Set(ledgerItems.map((i) => i.id));
				const uniqueNew = incoming.filter((i) => !existingIds.has(i.id));
				ledgerItems = [...ledgerItems, ...uniqueNew];
			}

			nextCursor = typeof data.nextCursor === 'string' ? data.nextCursor : '';
			hasMore = Boolean(data.hasMore && nextCursor);
		} catch (err: unknown) {
			ledgerError = err instanceof Error ? err.message : 'Unable to load seller ledger.';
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
				if (!snap.exists()) return;
				const d = snap.data();
				const sellerEnabled = Boolean(d.isSeller ?? d.IsSeller ?? false);
				if (!sellerEnabled) {
					cleanupListener();
					void goto('/profile', { replace: true });
					return;
				}
				sellerBalance = Number(d.sellerBalance ?? d.SellerBalance ?? 0);
				isAuthChecked = true;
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

	function handleSearchInput(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		const cleaned = target.value.replace(/\D/g, '').slice(0, 9);
		searchQuery = cleaned;
		target.value = cleaned;
		searchError = '';
		if (foundUser && cleaned !== foundUser.userId) {
			hasSearched = false;
			foundUser = null;
			isTransferPanelOpen = false;
			amountInput = '';
			transferError = '';
		}
	}

	function handleAmountInput(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		const cleaned = target.value.replace(/\D/g, '').slice(0, 9);
		amountInput = cleaned;
		target.value = cleaned;
		transferError = '';
	}

	async function executeSearch(e?: SubmitEvent) {
		if (e) e.preventDefault();
		const cleanId = searchQuery.trim();
		if (!/^\d{9}$/.test(cleanId)) {
			notifyHaptic(NotificationType.Warning);
			searchError = 'Enter a valid 9-digit User ID.';
			return;
		}

		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		triggerHaptic(ImpactStyle.Light);
		isSearching = true;
		searchError = '';
		transferError = '';
		successBanner = '';
		foundUser = null;
		isTransferPanelOpen = false;
		amountInput = '';

		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch(`/seller/search?userId=${encodeURIComponent(cleanId)}`, {
				headers: { Authorization: `Bearer ${idToken}` }
			});
			const data = await res.json().catch(() => ({}));

			if (res.status === 403 && data?.code === 'NOT_A_SELLER') {
				await goto('/profile', { replace: true });
				return;
			}
			if (!res.ok) {
				throw new Error(data.error || 'User search failed.');
			}

			hasSearched = true;
			if (data.found && data.user) {
				foundUser = data.user as SellerTargetUser;
			} else {
				foundUser = null;
			}
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			searchError = err instanceof Error ? err.message : 'Unable to search user.';
		} finally {
			isSearching = false;
		}
	}

	function handleSelectFoundUser() {
		if (!foundUser) return;
		triggerHaptic(ImpactStyle.Light);
		isTransferPanelOpen = !isTransferPanelOpen;
		transferError = '';
	}

	function applyQuickAmount(amt: number) {
		triggerHaptic(ImpactStyle.Light);
		const capped = sellerBalance > 0 ? Math.min(amt, sellerBalance) : amt;
		amountInput = String(capped);
		transferError = '';
	}

	function openConfirmModal() {
		if (!foundUser) return;
		if (parsedAmount <= 0) {
			notifyHaptic(NotificationType.Warning);
			transferError = 'Please enter a valid diamond amount.';
			return;
		}
		if (parsedAmount > sellerBalance) {
			notifyHaptic(NotificationType.Error);
			transferError = 'Insufficient Seller Balance.';
			return;
		}
		triggerHaptic(ImpactStyle.Light);
		transferError = '';
		isConfirmOpen = true;
	}

	async function handleConfirmTransfer() {
		if (!foundUser || !canOpenConfirm) return;
		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		isTransferring = true;
		transferError = '';
		triggerHaptic(ImpactStyle.Medium);

		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch('/seller/transfer', {
				method: 'POST',
				retryOnFailover: false,
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({
					targetUserId: foundUser.userId,
					amount: parsedAmount,
					requestId: createRequestId()
				})
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Transfer failed.');
			}

			if (typeof data.sellerBalance === 'number') {
				sellerBalance = data.sellerBalance;
			}

			if (data.entry && typeof data.entry === 'object') {
				const newItem = data.entry as SellerLedgerItem;
				ledgerItems = [newItem, ...ledgerItems.filter((i) => i.id !== newItem.id)];
			}

			const sentAmount = parsedAmount;
			const recName = foundUser.username;
			const recId = foundUser.userId;

			isConfirmOpen = false;
			amountInput = '';
			isTransferPanelOpen = false;
			notifyHaptic(NotificationType.Success);
			successBanner = `Added ${formatNumber(sentAmount)} diamonds to ${recName} (ID: ${recId})`;
		} catch (err: unknown) {
			isConfirmOpen = false;
			notifyHaptic(NotificationType.Error);
			transferError = err instanceof Error ? err.message : 'Transfer failed. Please try again.';
		} finally {
			isTransferring = false;
		}
	}

	function handleBack() {
		triggerHaptic(ImpactStyle.Light);
		void goto('/profile');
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
				Seller Balance
			</h1>

			<div class="h-10 w-10"></div>
		</div>
	</header>

	<main
		class="mx-auto flex w-full max-w-[460px] flex-col gap-4 px-4 pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]"
	>
		<!-- 1. Hero Seller Balance Card -->
		<section
			class="relative overflow-hidden rounded-[28px] border border-violet-300/50 bg-gradient-to-br from-[#4c1d95] via-[#7e22ce] to-[#db2777] p-5 text-white shadow-[0_16px_38px_rgba(126,34,206,0.34)]"
		>
			<div
				class="pointer-events-none absolute -top-10 -right-10 h-36 w-36 rounded-full bg-white/15 blur-xl"
			></div>

			<div class="relative z-10 flex items-center justify-between gap-2">
				<div class="flex items-center gap-2">
					<span
						class="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm"
					>
						<Store class="h-5 w-5 text-amber-200" />
					</span>
					<span class="text-xs font-bold tracking-wider text-purple-100 uppercase">
						Official Seller Balance
					</span>
				</div>

				<span
					class="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-extrabold text-amber-200 backdrop-blur-sm"
				>
					<BadgeCheck class="h-3.5 w-3.5" />
					Verified
				</span>
			</div>

			<p class="relative z-10 mt-3 text-3xl font-black tracking-tight text-white tabular-nums">
				{formatNumber(sellerBalance)}
			</p>

			<p class="relative z-10 mt-2 text-[11px] font-medium text-white/80">
				Transfer-only diamonds balance &bull; Credits only Diamonds wallet
			</p>
		</section>

		<!-- 2. Search User by 9-Digit User ID + Add Diamonds Box -->
		<section
			class="rounded-[24px] border border-pink-200/70 bg-white/95 p-4 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:border-pink-300/20 dark:bg-[#230613]/92"
		>
			<div class="mb-2.5 flex items-center justify-between">
				<h2
					class="text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/55"
				>
					Transfer Diamonds
				</h2>
				<span class="text-[10.5px] font-semibold text-zinc-400 dark:text-pink-200/45">
					9-Digit User ID
				</span>
			</div>

			<form onsubmit={executeSearch} class="flex items-center gap-2">
				<div
					class="relative flex h-11 min-w-0 flex-1 items-center rounded-2xl border border-pink-200/85 bg-pink-50/55 px-3.5 transition-all focus-within:border-[#ff2e93] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#ff2e93]/20 dark:border-pink-300/20 dark:bg-[#32091b]/85 dark:focus-within:border-[#ff2e93] dark:focus-within:bg-[#3f0c23]"
				>
					<Search class="mr-2 h-4 w-4 shrink-0 text-zinc-400 dark:text-pink-200/50" />
					<input
						type="tel"
						inputmode="numeric"
						enterkeyhint="search"
						maxlength={9}
						value={searchQuery}
						oninput={handleSearchInput}
						placeholder="Enter 9-digit User ID"
						class="h-full w-full appearance-none border-0 bg-transparent text-sm font-bold tracking-wider text-zinc-900 placeholder-zinc-400 outline-none focus:ring-0 dark:text-white dark:placeholder-pink-200/40"
					/>
					{#if searchQuery}
						<button
							type="button"
							aria-label="Clear search"
							onclick={() => {
								searchQuery = '';
								hasSearched = false;
								foundUser = null;
								isTransferPanelOpen = false;
								searchError = '';
								transferError = '';
							}}
							class="ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-200/80 text-zinc-600 dark:bg-white/15 dark:text-pink-100"
						>
							<X class="h-3.5 w-3.5" />
						</button>
					{/if}
				</div>

				<button
					type="submit"
					disabled={isSearching || searchQuery.length !== 9}
					class="flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-4 text-xs font-extrabold text-white shadow-md transition active:scale-95 disabled:opacity-45"
				>
					{#if isSearching}
						<Loader2 class="h-4 w-4 animate-spin" />
					{:else}
						Search
					{/if}
				</button>
			</form>

			{#if searchError}
				<p class="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-300">
					<AlertCircle class="h-3.5 w-3.5 shrink-0" />
					<span>{searchError}</span>
				</p>
			{/if}

			{#if successBanner}
				<div
					class="mt-3 flex items-center gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-950/60 dark:text-emerald-200"
				>
					<CheckCircle2 class="h-4 w-4 shrink-0" />
					<span>{successBanner}</span>
				</div>
			{/if}

			{#if hasSearched && !isSearching && !foundUser && !searchError}
				<div
					class="mt-3 flex flex-col items-center rounded-2xl border border-dashed border-pink-200/80 bg-pink-50/40 px-4 py-6 text-center dark:border-pink-300/20 dark:bg-white/[0.03]"
				>
					<UserX class="h-7 w-7 text-zinc-400 dark:text-pink-200/50" />
					<p class="mt-2 text-xs font-bold text-zinc-700 dark:text-white">No user found</p>
					<p class="mt-0.5 text-[11px] text-zinc-500 dark:text-pink-200/55">
						Check the 9-digit User ID and try again.
					</p>
				</div>
			{/if}

			{#if foundUser}
				<!-- Found User Preview Card (Tap to expand Add Diamonds input; NO target balance shown) -->
				<div class="mt-3.5 space-y-3">
					<button
						type="button"
						onclick={handleSelectFoundUser}
						class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3 text-left transition active:scale-[0.99] {isTransferPanelOpen
							? 'border-[#ff2e93] bg-pink-50/80 shadow-[0_6px_20px_rgba(255,46,147,0.14)] dark:border-[#ff4da6] dark:bg-[#ff2e93]/12'
							: 'border-pink-200/80 bg-[#f8f5fb]/80 hover:border-[#ff2e93]/50 dark:border-white/15 dark:bg-white/[0.05]'}"
					>
						<div class="flex min-w-0 flex-1 items-center gap-3">
							<AvatarFrame
								avatarUrl={foundUser.avatarUrl}
								username={foundUser.username}
								size="sm"
							/>

							<div class="min-w-0 flex-1">
								<div class="flex items-center gap-1.5">
									<p class="truncate text-sm font-extrabold text-zinc-900 dark:text-white">
										{foundUser.username}
									</p>
									{#if foundUser.isSelf}
										<span
											class="shrink-0 rounded-full bg-violet-500/15 px-2 py-0.5 text-[9.5px] font-extrabold text-violet-700 dark:bg-violet-400/20 dark:text-violet-200"
										>
											You
										</span>
									{/if}
								</div>

								<div class="mt-1 flex flex-wrap items-center gap-1.5">
									<span
										class="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 dark:text-pink-200/65"
									>
										<IdCard class="h-3 w-3" />
										{foundUser.userId}
									</span>

									{#if foundUser.gender === 'female'}
										<span
											class="inline-flex items-center gap-0.5 rounded-full bg-pink-500/15 px-1.5 py-0.5 text-[10px] font-bold text-pink-600 dark:text-pink-300"
										>
											<Venus class="h-2.5 w-2.5" />
											{#if foundUser.age > 0}{foundUser.age}{/if}
										</span>
									{:else if foundUser.gender === 'male'}
										<span
											class="inline-flex items-center gap-0.5 rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-300"
										>
											<Mars class="h-2.5 w-2.5" />
											{#if foundUser.age > 0}{foundUser.age}{/if}
										</span>
									{/if}

									<LevelPill
										kind={foundUser.levelType}
										level={foundUser.level}
										badgeStyle={foundUser.badgeStyle ?? null}
									/>
								</div>
							</div>
						</div>

						<span
							class="shrink-0 rounded-xl px-2.5 py-1 text-[10.5px] font-extrabold {isTransferPanelOpen
								? 'bg-[#ff2e93] text-white'
								: 'bg-pink-100 text-[#ff2e93] dark:bg-white/10 dark:text-pink-200'}"
						>
							{isTransferPanelOpen ? 'Selected' : 'Select'}
						</span>
					</button>

					{#if isTransferPanelOpen}
						<div
							class="rounded-2xl border border-pink-200/80 bg-[#f8f5fb]/90 p-3.5 dark:border-pink-300/20 dark:bg-[#19040e]/90"
						>
							<label
								for="seller-diamonds-amount"
								class="block text-[11px] font-bold tracking-wider text-zinc-500 uppercase dark:text-pink-200/65"
							>
								Diamonds to Add
							</label>

							<div
								class="mt-2 flex h-12 items-center gap-2 rounded-2xl border border-pink-200/85 bg-white px-3.5 focus-within:border-[#ff2e93] focus-within:ring-2 focus-within:ring-[#ff2e93]/20 dark:border-pink-300/25 dark:bg-[#2c0818]"
							>
								<Gem class="h-5 w-5 shrink-0 text-amber-500 dark:text-amber-300" />
								<input
									id="seller-diamonds-amount"
									type="tel"
									inputmode="numeric"
									value={amountInput}
									oninput={handleAmountInput}
									placeholder="Enter diamonds amount"
									class="h-full w-full appearance-none border-0 bg-transparent text-base font-black text-zinc-900 placeholder-zinc-400 outline-none focus:ring-0 tabular-nums dark:text-white dark:placeholder-pink-200/40"
								/>
							</div>

							<!-- Quick Fill Chips -->
							<div class="mt-2.5 grid grid-cols-4 gap-1.5">
								{#each QUICK_AMOUNTS as chip (chip)}
									<button
										type="button"
										onclick={() => applyQuickAmount(chip)}
										class="cursor-pointer rounded-xl border border-pink-200/75 bg-white py-1.5 text-[11px] font-extrabold text-zinc-700 transition hover:border-[#ff2e93] active:scale-95 dark:border-white/12 dark:bg-white/[0.06] dark:text-pink-100"
									>
										+{formatNumber(chip)}
									</button>
								{/each}
							</div>

							{#if parsedAmount > sellerBalance}
								<p class="mt-2 text-xs font-semibold text-rose-600 dark:text-rose-300">
									Amount exceeds your Seller Balance ({formatNumber(sellerBalance)}).
								</p>
							{:else if transferError}
								<p class="mt-2 text-xs font-semibold text-rose-600 dark:text-rose-300">
									{transferError}
								</p>
							{/if}

							<button
								type="button"
								disabled={!canOpenConfirm}
								onclick={openConfirmModal}
								class="mt-3 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] text-xs font-black tracking-wider text-white uppercase shadow-[0_10px_24px_rgba(255,46,147,0.3)] transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
							>
								<Send class="h-4 w-4" />
								<span>
									{parsedAmount > 0
										? `Add ${formatNumber(parsedAmount)} Diamonds`
										: 'Add Diamonds'}
								</span>
							</button>
						</div>
					{/if}
				</div>
			{/if}
		</section>

		<!-- 3. Seller Transfer Ledger -->
		<section class="space-y-2.5">
			<div class="flex items-center justify-between px-1">
				<h2
					class="text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/50"
				>
					Seller Transfer Ledger
				</h2>
				<button
					type="button"
					onclick={() => {
						triggerHaptic(ImpactStyle.Light);
						void fetchLedgerChunk(true);
					}}
					class="inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-[#ff2e93] active:opacity-70 dark:text-pink-300"
				>
					<RefreshCw class="h-3 w-3" />
					Refresh
				</button>
			</div>

			{#if isInitialLoading && !isAuthChecked}
				<div class="flex items-center justify-center py-14">
					<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
				</div>
			{:else if ledgerError && ledgerItems.length === 0}
				<div
					class="rounded-[24px] border border-rose-300/60 bg-white/95 p-6 text-center shadow-lg dark:border-rose-400/30 dark:bg-[#230613]"
				>
					<p class="text-xs font-medium text-rose-600 dark:text-rose-200">{ledgerError}</p>
					<button
						type="button"
						onclick={() => void fetchLedgerChunk(true)}
						class="mt-4 inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-5 text-xs font-bold text-white uppercase shadow-md active:scale-95"
					>
						<RefreshCw class="h-3.5 w-3.5" />
						Retry
					</button>
				</div>
			{:else if ledgerItems.length === 0}
				<div
					class="flex flex-col items-center rounded-[24px] border border-pink-200/70 bg-white/95 px-6 py-10 text-center shadow-[0_12px_32px_rgba(255,46,147,0.06)] dark:border-pink-300/15 dark:bg-[#230613]/85"
				>
					<div
						class="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/12 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300"
					>
						<ArrowUpRight class="h-6 w-6" />
					</div>
					<h3 class="mt-3 text-sm font-extrabold text-zinc-900 dark:text-white">
						No transfers yet
					</h3>
					<p class="mt-1 max-w-[260px] text-xs leading-relaxed text-zinc-500 dark:text-pink-200/55">
						Every diamond recharge you send will be logged here with recipient details.
					</p>
				</div>
			{:else}
				<div class="space-y-2.5">
					{#each ledgerItems as entry (entry.id)}
						<div
							class="flex items-center justify-between gap-3 rounded-[22px] border border-pink-200/70 bg-white/95 p-3.5 shadow-[0_8px_24px_rgba(255,46,147,0.06)] backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#230613]/92"
						>
							<div class="flex min-w-0 flex-1 items-center gap-3">
								<AvatarFrame
									avatarUrl={entry.recipientAvatarUrl}
									username={entry.recipientUsername}
									size="sm"
								/>

								<div class="min-w-0 flex-1">
									<div class="flex items-center gap-1.5">
										<p class="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
											{entry.recipientUsername}
										</p>
										{#if entry.isSelfTransfer}
											<span
												class="shrink-0 rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[9px] font-bold text-violet-700 dark:bg-violet-400/20 dark:text-violet-200"
											>
												Self
											</span>
										{/if}
									</div>

									<p class="mt-0.5 truncate text-[11px] font-semibold text-zinc-500 dark:text-pink-200/65">
										ID: {entry.recipientUserId}
									</p>

									<p class="mt-0.5 text-[10px] font-medium text-zinc-400 dark:text-pink-200/40">
										{formatTimestamp(entry.createdAt)} &bull; Bal: {formatNumber(entry.balanceAfter)}
									</p>
								</div>
							</div>

							<div class="shrink-0 text-right">
								<p class="font-mono text-sm font-black text-rose-600 tabular-nums dark:text-rose-400">
									-{formatNumber(entry.amount)}
								</p>
								<span class="text-[10px] font-semibold text-zinc-400 dark:text-pink-200/45">
									Diamonds
								</span>
							</div>
						</div>
					{/each}
				</div>

				<div bind:this={sentinelEl} class="flex flex-col items-center justify-center py-4">
					{#if isLoadingMore}
						<Loader2 class="h-5 w-5 animate-spin text-[#ff2e93]" />
					{:else if !hasMore}
						<p class="text-[11px] font-medium text-zinc-400 dark:text-pink-200/40">
							End of seller ledger
						</p>
					{/if}
				</div>
			{/if}
		</section>
	</main>
</div>

<!-- Confirm Transfer Modal -->
{#if isConfirmOpen && foundUser}
	<button
		type="button"
		aria-label="Cancel transfer"
		onclick={() => {
			if (!isTransferring) isConfirmOpen = false;
		}}
		class="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px]"
	></button>

	<div
		role="dialog"
		aria-modal="true"
		aria-label="Confirm Diamond Transfer"
		class="pointer-events-none fixed inset-0 z-50 flex items-center justify-center px-5 select-none"
	>
		<div
			class="pointer-events-auto relative w-full max-w-[340px] overflow-hidden rounded-[28px] border border-pink-200/80 bg-white p-5 text-center shadow-2xl dark:border-pink-300/25 dark:bg-gradient-to-b dark:from-[#2c091a] dark:to-[#16030c]"
		>
			<div
				class="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#a855f7] via-[#ff2e93] to-[#f59e0b]"
			></div>

			<button
				type="button"
				disabled={isTransferring}
				onclick={() => (isConfirmOpen = false)}
				aria-label="Close confirmation"
				class="absolute top-3.5 right-3.5 flex h-7 w-7 items-center justify-center rounded-full bg-zinc-100 text-zinc-600 active:scale-90 disabled:opacity-45 dark:bg-white/10 dark:text-white/80"
			>
				<X class="h-4 w-4" />
			</button>

			<p class="text-sm font-black text-zinc-900 dark:text-white">Confirm Diamond Transfer</p>

			<div
				class="mt-3.5 flex items-center gap-3 rounded-2xl border border-pink-200/70 bg-pink-50/55 p-3 text-left dark:border-white/10 dark:bg-white/[0.05]"
			>
				<AvatarFrame
					avatarUrl={foundUser.avatarUrl}
					username={foundUser.username}
					size="sm"
				/>
				<div class="min-w-0 flex-1">
					<p class="truncate text-sm font-extrabold text-zinc-900 dark:text-white">
						{foundUser.username}
					</p>
					<p class="text-xs font-semibold text-zinc-500 dark:text-pink-200/65">
						ID: {foundUser.userId}
					</p>
				</div>
			</div>

			<div
				class="mt-3.5 inline-flex items-center justify-center gap-2 rounded-2xl border border-amber-300/40 bg-amber-500/10 px-4 py-2.5 text-2xl font-black text-amber-600 tabular-nums dark:text-amber-300"
			>
				<Gem class="h-6 w-6" />
				<span>+{formatNumber(parsedAmount)}</span>
			</div>

			<p class="mt-2 text-[11px] font-semibold text-zinc-500 dark:text-pink-200/60">
				Remaining Seller Balance:
				<span class="font-extrabold text-zinc-800 dark:text-white">
					{formatNumber(remainingAfterTransfer)}
				</span>
			</p>

			<div class="mt-4 flex items-center gap-2">
				<button
					type="button"
					disabled={isTransferring}
					onclick={() => (isConfirmOpen = false)}
					class="flex h-11 flex-1 cursor-pointer items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-50 text-xs font-bold text-zinc-700 active:scale-95 disabled:opacity-45 dark:border-white/15 dark:bg-white/[0.06] dark:text-white/85"
				>
					Cancel
				</button>

				<button
					type="button"
					disabled={isTransferring}
					onclick={() => void handleConfirmTransfer()}
					class="flex h-11 flex-[1.5] cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] text-xs font-black tracking-wide text-white uppercase shadow-lg active:scale-95 disabled:opacity-50"
				>
					{#if isTransferring}
						<Loader2 class="h-4 w-4 animate-spin" />
					{:else}
						Confirm
					{/if}
				</button>
			</div>
		</div>
	</div>
{/if}
