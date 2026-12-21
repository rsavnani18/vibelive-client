<script lang="ts">
	import { untrack } from 'svelte';
	import * as Sheet from '#lib/components/ui/sheet';
	import type { PartySeatState } from '#lib/party';
	import {
		fetchPartyGiftCatalog,
		formatDiamonds,
		sendPartyGiftRequest,
		type PartyGiftCatalogItem
	} from '#lib/partyGifts';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import { Check, Gem, Gift, Loader2, UserRound, X } from '@lucide/svelte';

	let {
		open = $bindable(false),
		roomId,
		myUid = '',
		seats = [],
		lockedTargetUid = null,
		onToast
	}: {
		open?: boolean;
		roomId: string;
		myUid?: string;
		seats?: PartySeatState[];
		lockedTargetUid?: string | null;
		onToast: (msg: string) => void;
	} = $props();

	let gifts = $state<PartyGiftCatalogItem[]>([]);
	let walletBalance = $state(0);
	let loadingCatalog = $state(false);
	let catalogError = $state('');

	let selectedTargetUids = $state<string[]>([]);
	let selectedGiftId = $state('');
	let isSending = $state(false);

	let isLockedMode = $derived(Boolean(lockedTargetUid));
	let seatedUsers = $derived(seats.filter((s) => Boolean(s.uid)));
	let eligibleTargets = $derived(seatedUsers.filter((s) => s.uid !== myUid));
	let lockedTargetSeat = $derived(
		lockedTargetUid ? (eligibleTargets.find((s) => s.uid === lockedTargetUid) ?? null) : null
	);
	let allEligibleSelected = $derived(
		!isLockedMode &&
			eligibleTargets.length > 0 &&
			eligibleTargets.every((s) => selectedTargetUids.includes(s.uid))
	);

	let activeGift = $derived(gifts.find((g) => g.id === selectedGiftId) ?? null);
	let totalCost = $derived(
		activeGift ? activeGift.diamonds * selectedTargetUids.length : 0
	);
	let canAfford = $derived(totalCost > 0 && walletBalance >= totalCost);

	function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {});
	}

	// Only initialize selection & fetch catalog on the false -> true open transition (never re-trigger on catalog state updates)
	let wasOpen = false;
	$effect(() => {
		const isOpen = open;
		const lockedUid = lockedTargetUid;
		if (isOpen && !wasOpen) {
			wasOpen = true;
			untrack(() => {
				if (lockedUid && lockedUid !== myUid) {
					const isSeated = eligibleTargets.some((s) => s.uid === lockedUid);
					selectedTargetUids = isSeated ? [lockedUid] : [];
				} else {
					selectedTargetUids = [];
				}
				void loadCatalog();
			});
		} else if (!isOpen && wasOpen) {
			wasOpen = false;
		}
	});

	// Keep selected targets synced if someone leaves a seat while sheet is open
	$effect(() => {
		if (!open) return;
		const validSet = new Set(eligibleTargets.map((s) => s.uid));
		const lockedUid = lockedTargetUid;
		untrack(() => {
			if (lockedUid) {
				const shouldHave = validSet.has(lockedUid) ? [lockedUid] : [];
				if (
					shouldHave.length !== selectedTargetUids.length ||
					shouldHave[0] !== selectedTargetUids[0]
				) {
					selectedTargetUids = shouldHave;
				}
				return;
			}
			const filtered = selectedTargetUids.filter((uid) => validSet.has(uid));
			if (filtered.length !== selectedTargetUids.length) {
				selectedTargetUids = filtered;
			}
		});
	});

	async function loadCatalog() {
		loadingCatalog = gifts.length === 0;
		catalogError = '';
		try {
			const res = await fetchPartyGiftCatalog();
			gifts = res.gifts;
			walletBalance = res.walletBalance;
			if (!selectedGiftId || !res.gifts.some((g) => g.id === selectedGiftId)) {
				selectedGiftId = res.gifts[0]?.id ?? '';
			}
		} catch (err: unknown) {
			catalogError = err instanceof Error ? err.message : 'Unable to load gifts.';
		} finally {
			loadingCatalog = false;
		}
	}

	function handleToggleSeatTarget(seat: PartySeatState) {
		if (isLockedMode) return;
		if (seat.uid === myUid) {
			notifyHaptic(NotificationType.Warning);
			onToast('You cannot send a gift to yourself');
			return;
		}
		tapHaptic(ImpactStyle.Light);
		if (selectedTargetUids.includes(seat.uid)) {
			selectedTargetUids = selectedTargetUids.filter((id) => id !== seat.uid);
		} else {
			selectedTargetUids = [...selectedTargetUids, seat.uid];
		}
	}

	function handleToggleAllTargets() {
		if (isLockedMode) return;
		if (eligibleTargets.length === 0) {
			onToast('No other seated users available');
			return;
		}
		tapHaptic(ImpactStyle.Light);
		if (allEligibleSelected) {
			selectedTargetUids = [];
		} else {
			selectedTargetUids = eligibleTargets.map((s) => s.uid);
		}
	}

	async function handleSendGift() {
		if (isSending) return;
		if (!activeGift) {
			onToast('Select a gift first');
			return;
		}
		if (selectedTargetUids.length === 0) {
			notifyHaptic(NotificationType.Warning);
			onToast(isLockedMode ? 'User is no longer seated' : 'Select at least one seated user');
			return;
		}
		if (walletBalance < totalCost) {
			notifyHaptic(NotificationType.Error);
			onToast('Insufficient diamonds');
			return;
		}

		isSending = true;
		tapHaptic(ImpactStyle.Medium);

		try {
			const res = await sendPartyGiftRequest(roomId, activeGift.id, selectedTargetUids);
			walletBalance = res.walletBalance;
			notifyHaptic(NotificationType.Success);
			open = false;
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			onToast(err instanceof Error ? err.message : 'Could not send gift');
		} finally {
			isSending = false;
		}
	}
</script>

<Sheet.Root bind:open>
	<Sheet.Content
		side="bottom"
		showCloseButton={false}
		class="mx-auto flex max-h-[540px] min-h-[340px] w-full max-w-[480px] flex-col gap-0 overflow-hidden rounded-t-[28px] border-t border-purple-300/25 !bg-[#180724] p-0 !text-white select-none data-[side=bottom]:h-[62dvh]"
	>
		<!-- Header & Seated Recipients Bar -->
		<div class="shrink-0 border-b border-white/10 px-4 pt-2.5 pb-3">
			<div class="mx-auto h-1 w-10 rounded-full bg-white/25"></div>
			<Sheet.Title class="sr-only">Send Gift</Sheet.Title>

			<div class="mt-2.5 flex items-center justify-between">
				<div class="flex items-center gap-1.5">
					<Gift class="h-4 w-4 text-fuchsia-400" />
					<span class="text-xs font-extrabold text-white">Send To</span>
					{#if isLockedMode}
						{#if lockedTargetSeat}
							<span
								class="rounded-full bg-fuchsia-500/25 px-2 py-0.5 text-[10px] font-extrabold text-fuchsia-200"
							>
								{lockedTargetSeat.username || `Seat ${lockedTargetSeat.seatNumber}`}
							</span>
						{:else}
							<span class="text-[11px] font-semibold text-rose-300">
								User left the seat
							</span>
						{/if}
					{:else if selectedTargetUids.length > 0}
						<span
							class="rounded-full bg-fuchsia-500/25 px-2 py-0.5 text-[10px] font-extrabold text-fuchsia-200"
						>
							{selectedTargetUids.length} selected
						</span>
					{:else}
						<span class="text-[11px] font-medium text-purple-200/55">
							Tap avatar to select
						</span>
					{/if}
				</div>

				<button
					type="button"
					onclick={() => (open = false)}
					aria-label="Close gifts"
					class="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-purple-200 active:scale-90"
				>
					<X class="h-4 w-4" />
				</button>
			</div>

			{#if isLockedMode}
				<!-- Single-Recipient Profile Mode: ONLY the selected user's avatar -->
				<div class="mt-2.5 flex items-center gap-3 pt-1 pb-0.5">
					{#if lockedTargetSeat}
						<div class="flex items-center gap-2.5 rounded-2xl border border-fuchsia-400/35 bg-fuchsia-500/12 px-2.5 py-1.5">
							<div
								class="relative rounded-full bg-gradient-to-tr from-amber-400 via-[#ff2e93] to-purple-400 p-[2px] shadow-[0_0_12px_rgba(255,46,147,0.65)]"
							>
								<div class="h-10 w-10 overflow-hidden rounded-full border border-[#180724] bg-[#2a0c3d]">
									{#if lockedTargetSeat.avatarUrl}
										<img
											src={lockedTargetSeat.avatarUrl}
											alt={lockedTargetSeat.username}
											draggable="false"
											class="h-full w-full object-cover"
										/>
									{:else}
										<div class="flex h-full w-full items-center justify-center">
											<UserRound class="h-4 w-4 text-purple-200/75" />
										</div>
									{/if}
								</div>
								<span
									class="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-[#180724] bg-[#ff2e93] text-white"
								>
									<Check class="h-2.5 w-2.5" strokeWidth={3} />
								</span>
							</div>

							<div class="min-w-0">
								<p class="max-w-[180px] truncate text-xs font-extrabold text-white">
									{lockedTargetSeat.username || `Seat ${lockedTargetSeat.seatNumber}`}
								</p>
								<p class="text-[10px] font-semibold text-purple-200/70">
									Seat {lockedTargetSeat.seatNumber}
								</p>
							</div>
						</div>
					{:else}
						<p class="py-2 text-xs text-rose-300/85">This user is no longer on a seat.</p>
					{/if}
				</div>
			{:else}
				<!-- Multi-Recipient Mode: Seated Avatars Strip (None selected by default; self disabled) -->
				<div class="gift-strip mt-2.5 flex items-center gap-2.5 overflow-x-auto pt-1 pb-1">
					{#if eligibleTargets.length > 1}
						<button
							type="button"
							onclick={handleToggleAllTargets}
							class="flex h-11 shrink-0 flex-col items-center justify-center rounded-2xl border px-3 text-[11px] font-extrabold transition active:scale-95 {allEligibleSelected
								? 'border-fuchsia-400 bg-gradient-to-r from-[#a855f7] to-[#ff2e93] text-white shadow-sm'
								: 'border-white/15 bg-white/[0.07] text-purple-100'}"
						>
							<span>All</span>
							<span class="text-[9px] font-bold opacity-80">{eligibleTargets.length}</span>
						</button>
					{/if}

					{#if seatedUsers.length === 0}
						<p class="py-2 text-xs text-purple-200/60">No users on seats right now.</p>
					{:else}
						{#each seatedUsers as seat (seat.uid)}
							{@const isSelf = seat.uid === myUid}
							{@const isSelected = !isSelf && selectedTargetUids.includes(seat.uid)}
							<button
								type="button"
								onclick={() => handleToggleSeatTarget(seat)}
								class="flex shrink-0 flex-col items-center gap-1 transition active:scale-95 {isSelf
									? 'opacity-45'
									: ''}"
							>
								<div
									class="relative rounded-full p-[2px] transition {isSelected
										? 'bg-gradient-to-tr from-amber-400 via-[#ff2e93] to-purple-400 shadow-[0_0_12px_rgba(255,46,147,0.65)]'
										: 'bg-white/15'}"
								>
									<div class="h-10 w-10 overflow-hidden rounded-full border border-[#180724] bg-[#2a0c3d]">
										{#if seat.avatarUrl}
											<img
												src={seat.avatarUrl}
												alt={seat.username}
												draggable="false"
												class="h-full w-full object-cover"
											/>
										{:else}
											<div class="flex h-full w-full items-center justify-center">
												<UserRound class="h-4 w-4 text-purple-200/75" />
											</div>
										{/if}
									</div>

									{#if isSelected}
										<span
											class="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-[#180724] bg-[#ff2e93] text-white"
										>
											<Check class="h-2.5 w-2.5" strokeWidth={3} />
										</span>
									{/if}

									<span
										class="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-black/85 px-1.5 text-[9px] font-extrabold text-white"
									>
										{isSelf ? 'You' : seat.seatNumber}
									</span>
								</div>
								<span class="max-w-[52px] truncate text-[10px] font-semibold text-purple-100/85">
									{seat.username || `Seat ${seat.seatNumber}`}
								</span>
							</button>
						{/each}
					{/if}
				</div>
			{/if}
		</div>

		<!-- Gift Grid (Clean, scrollable, zero category/premium tags) -->
		<div class="gift-scroll min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-3.5 py-3">
			{#if loadingCatalog}
				<div class="grid grid-cols-3 gap-2.5">
					{#each Array.from({ length: 3 }) as _, i (i)}
						<div class="h-32 animate-pulse rounded-2xl border border-white/10 bg-white/[0.05]"></div>
					{/each}
				</div>
			{:else if catalogError}
				<div class="flex flex-col items-center justify-center py-10 text-center">
					<p class="text-xs font-semibold text-rose-300">{catalogError}</p>
					<button
						type="button"
						onclick={() => void loadCatalog()}
						class="mt-3 rounded-xl bg-white/10 px-4 py-1.5 text-xs font-bold text-white"
					>
						Retry
					</button>
				</div>
			{:else}
				<div class="grid grid-cols-3 gap-2.5">
					{#each gifts as gift (gift.id)}
						{@const isPicked = selectedGiftId === gift.id}
						<button
							type="button"
							onclick={() => {
								selectedGiftId = gift.id;
								tapHaptic(ImpactStyle.Light);
							}}
							class="flex flex-col items-center rounded-2xl border px-2 py-2.5 transition active:scale-95 {isPicked
								? 'border-fuchsia-400 bg-fuchsia-500/18 shadow-[0_0_18px_rgba(232,121,249,0.28)]'
								: 'border-white/10 bg-white/[0.04] hover:border-white/20'}"
						>
							<div class="flex h-16 w-16 items-center justify-center">
								{#if gift.thumbUrl}
									<img
										src={gift.thumbUrl}
										alt={gift.name}
										loading="eager"
										draggable="false"
										class="h-full w-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
									/>
								{:else}
									<Gift class="h-8 w-8 text-fuchsia-300" />
								{/if}
							</div>

							<p class="mt-1.5 max-w-full truncate text-[11px] font-extrabold text-white">
								{gift.name}
							</p>

							<div class="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-amber-300">
								<Gem class="h-3 w-3 shrink-0" />
								<span class="tabular-nums">{formatDiamonds(gift.diamonds)}</span>
							</div>
						</button>
					{/each}
				</div>
			{/if}
		</div>

		<!-- Bottom Wallet Balance + Send CTA -->
		<div
			class="flex shrink-0 items-center justify-between gap-3 border-t border-white/10 bg-[#12041c] px-4 pt-2.5 pb-[max(0.9rem,env(safe-area-inset-bottom))]"
		>
			<div class="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1.5">
				<Gem class="h-3.5 w-3.5 text-amber-300" />
				<span class="text-xs font-extrabold text-white tabular-nums">
					{formatDiamonds(walletBalance)}
				</span>
			</div>

			<button
				type="button"
				disabled={isSending || !activeGift || selectedTargetUids.length === 0 || !canAfford}
				onclick={handleSendGift}
				class="inline-flex h-10 min-w-[132px] items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#ff2e93] px-5 text-xs font-extrabold text-white shadow-[0_6px_18px_rgba(255,46,147,0.35)] transition active:scale-95 disabled:opacity-45"
			>
				{#if isSending}
					<Loader2 class="h-4 w-4 animate-spin" />
					<span>Sending...</span>
				{:else if totalCost > 0}
					<span>Send</span>
					<span class="rounded-full bg-black/25 px-2 py-0.5 text-[10px] tabular-nums">
						{formatDiamonds(totalCost)}
					</span>
				{:else}
					<span>Send Gift</span>
				{/if}
			</button>
		</div>
	</Sheet.Content>
</Sheet.Root>

<style>
	.gift-scroll,
	.gift-strip {
		-webkit-overflow-scrolling: touch;
		scrollbar-width: none;
	}

	.gift-scroll::-webkit-scrollbar,
	.gift-strip::-webkit-scrollbar {
		display: none;
	}
</style>
