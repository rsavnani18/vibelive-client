<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { partySession } from '#lib/stores/partySession.svelte';
	import type { PartySeatState } from '#lib/party';
	import * as AlertDialog from '#lib/components/ui/alert-dialog';
	import { Button } from '#lib/components/ui/button';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import {
		Crown,
		Loader2,
		Lock,
		Maximize2,
		MicOff,
		Plus,
		Power,
		UserRound,
		X
	} from '@lucide/svelte';

	let {
		currentPath = '/',
		isAuthOrLegalRoute = false,
		maintenanceMode = false
	}: {
		currentPath?: string;
		isAuthOrLegalRoute?: boolean;
		maintenanceMode?: boolean;
	} = $props();

	let isOnPartyRoute = $derived(currentPath.startsWith('/party/'));
	let showPip = $derived(
		Boolean(partySession.room) && !isOnPartyRoute && !isAuthOrLegalRoute && !maintenanceMode
	);
	let showFloatingToast = $derived(
		Boolean(partySession.toastMsg) && !isOnPartyRoute && !isAuthOrLegalRoute && !maintenanceMode
	);

	let boxEl = $state<HTMLDivElement | null>(null);
	let posX = $state(0);
	let posY = $state(0);
	let hasPositioned = $state(false);
	let isDragging = $state(false);
	let showOwnerEndConfirm = $state(false);

	let activePointerId: number | null = null;
	let dragStartClientX = 0;
	let dragStartClientY = 0;
	let dragStartPosX = 0;
	let dragStartPosY = 0;
	let didDrag = false;

	const EDGE_MARGIN = 10;
	const TOP_MARGIN = 64;
	const BOTTOM_MARGIN = 92;

	let ownerSeat = $derived(partySession.orderedSeats.find((s) => s.seatNumber === 1) ?? null);
	let nineGuestSeats = $derived(
		partySession.orderedSeats.filter((s) => s.seatNumber >= 2 && s.seatNumber <= 9)
	);
	let sixSeats = $derived(partySession.orderedSeats.slice(0, 6));

	function getBoxSize(): { w: number; h: number } {
		const fallbackW = partySession.seatLayout === 9 ? 176 : 154;
		const fallbackH = partySession.seatLayout === 9 ? 148 : 118;
		return {
			w: boxEl?.offsetWidth || fallbackW,
			h: boxEl?.offsetHeight || fallbackH
		};
	}

	function clampPosition(x: number, y: number): { x: number; y: number } {
		if (typeof window === 'undefined') return { x, y };
		const { w, h } = getBoxSize();
		const maxX = Math.max(EDGE_MARGIN, window.innerWidth - w - EDGE_MARGIN);
		const maxY = Math.max(TOP_MARGIN, window.innerHeight - h - BOTTOM_MARGIN);
		return {
			x: Math.min(Math.max(EDGE_MARGIN, x), maxX),
			y: Math.min(Math.max(TOP_MARGIN, y), maxY)
		};
	}

	function snapToNearestEdge(x: number, y: number): { x: number; y: number } {
		if (typeof window === 'undefined') return { x, y };
		const { w } = getBoxSize();
		const clamped = clampPosition(x, y);
		const centerX = clamped.x + w / 2;
		const snappedX =
			centerX < window.innerWidth / 2
				? EDGE_MARGIN
				: Math.max(EDGE_MARGIN, window.innerWidth - w - EDGE_MARGIN);
		return { x: snappedX, y: clamped.y };
	}

	function initDefaultPosition() {
		if (typeof window === 'undefined') return;
		const { w, h } = getBoxSize();
		const defaultX = Math.max(EDGE_MARGIN, window.innerWidth - w - EDGE_MARGIN);
		const defaultY = Math.max(TOP_MARGIN, window.innerHeight - h - BOTTOM_MARGIN - 16);
		const clamped = clampPosition(defaultX, defaultY);
		posX = clamped.x;
		posY = clamped.y;
		hasPositioned = true;
	}

	$effect(() => {
		if (showPip) {
			if (!hasPositioned) {
				initDefaultPosition();
			} else {
				const clamped = clampPosition(posX, posY);
				posX = clamped.x;
				posY = clamped.y;
			}
		} else {
			showOwnerEndConfirm = false;
			isDragging = false;
			activePointerId = null;
			didDrag = false;
		}
	});

	onMount(() => {
		const handleResize = () => {
			if (!showPip || !hasPositioned) return;
			const snapped = snapToNearestEdge(posX, posY);
			posX = snapped.x;
			posY = snapped.y;
		};
		window.addEventListener('resize', handleResize);
		return () => window.removeEventListener('resize', handleResize);
	});

	function handlePointerDown(e: PointerEvent) {
		const target = e.target as HTMLElement | null;
		if (target?.closest('[data-pip-action="true"]')) return;
		if (e.button !== 0 && e.pointerType === 'mouse') return;

		activePointerId = e.pointerId;
		dragStartClientX = e.clientX;
		dragStartClientY = e.clientY;
		dragStartPosX = posX;
		dragStartPosY = posY;
		didDrag = false;
		isDragging = true;

		try {
			boxEl?.setPointerCapture(e.pointerId);
		} catch {
			// Ignore
		}
	}

	function handlePointerMove(e: PointerEvent) {
		if (!isDragging || activePointerId !== e.pointerId) return;
		const dx = e.clientX - dragStartClientX;
		const dy = e.clientY - dragStartClientY;

		if (!didDrag && Math.hypot(dx, dy) >= 6) {
			didDrag = true;
		}
		if (!didDrag) return;

		const next = clampPosition(dragStartPosX + dx, dragStartPosY + dy);
		posX = next.x;
		posY = next.y;
	}

	function handlePointerUp(e: PointerEvent) {
		if (!isDragging || activePointerId !== e.pointerId) return;
		try {
			boxEl?.releasePointerCapture(e.pointerId);
		} catch {
			// Ignore
		}
		const wasDragged = didDrag;
		activePointerId = null;
		isDragging = false;
		didDrag = false;

		if (wasDragged) {
			const snapped = snapToNearestEdge(posX, posY);
			posX = snapped.x;
			posY = snapped.y;
			void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		} else {
			void handleExpand();
		}
	}

	function handlePointerCancel(e: PointerEvent) {
		if (!isDragging || activePointerId !== e.pointerId) return;
		try {
			boxEl?.releasePointerCapture(e.pointerId);
		} catch {
			// Ignore
		}
		activePointerId = null;
		isDragging = false;
		didDrag = false;

		// Snap cleanly without accidentally expanding the room on Android gesture/shade cancel
		const snapped = snapToNearestEdge(posX, posY);
		posX = snapped.x;
		posY = snapped.y;
	}

	async function handleExpand() {
		const rid = partySession.room?.roomId;
		if (!rid) return;
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		await goto(`/party/${rid}`);
	}

	async function handleCloseTap(e: MouseEvent) {
		e.stopPropagation();
		if (partySession.isExiting) return;
		void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});

		if (partySession.isOwner) {
			showOwnerEndConfirm = true;
			return;
		}
		await partySession.exitOrEndRoom(false);
	}

	async function handleConfirmOwnerEnd() {
		const ok = await partySession.exitOrEndRoom(false);
		if (ok) {
			showOwnerEndConfirm = false;
		}
	}
</script>

{#snippet miniSeatCell(seat: PartySeatState, compact: boolean)}
	{@const occupied = Boolean(seat.uid)}
	{@const isOwnerSeat = seat.seatNumber === 1}
	{@const isMuted = seat.muted || seat.mutedByOwner}
	{@const soundLevel = occupied ? partySession.speakingLevels[seat.uid] ?? 0 : 0}
	{@const isSpeaking = occupied && !isMuted && soundLevel >= 3}
	{@const sizeClass = compact ? 'h-[28px] w-[28px]' : 'h-[34px] w-[34px]'}

	<div class="relative flex items-center justify-center {sizeClass}">
		{#if occupied}
			<div
				class="relative h-full w-full overflow-hidden rounded-full border-[1.5px] bg-[#2a0c3d] transition-shadow {isSpeaking
					? 'border-fuchsia-300 ring-2 ring-fuchsia-400/90 shadow-[0_0_10px_rgba(232,121,249,0.95)]'
					: isOwnerSeat
						? 'border-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.45)]'
						: 'border-purple-300/60'}"
			>
				{#if seat.avatarUrl}
					<img
						src={seat.avatarUrl}
						alt=""
						draggable="false"
						class="h-full w-full object-cover"
					/>
				{:else}
					<div class="flex h-full w-full items-center justify-center">
						<UserRound class="h-3.5 w-3.5 text-purple-200/80" />
					</div>
				{/if}
			</div>

			{#if isOwnerSeat}
				<span
					class="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 rounded-full bg-amber-400 p-[1.5px] text-[#2a0a18] shadow-sm"
				>
					<Crown class="h-2 w-2" />
				</span>
			{/if}

			{#if isMuted}
				<span
					class="pointer-events-none absolute -right-0.5 -bottom-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#1a0726] bg-rose-500 text-white"
				>
					<MicOff class="h-2 w-2" />
				</span>
			{/if}
		{:else if seat.locked}
			<div
				class="flex h-full w-full items-center justify-center rounded-full border border-amber-400/35 bg-black/45 text-amber-300/85"
			>
				<Lock class={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
			</div>
		{:else}
			<div
				class="flex h-full w-full items-center justify-center rounded-full border border-dashed border-purple-300/35 bg-white/[0.07] text-purple-200/80"
			>
				<Plus class={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} strokeWidth={2.4} />
			</div>
		{/if}
	</div>
{/snippet}

{#if showFloatingToast}
	<div
		class="pointer-events-none fixed top-[calc(4.5rem+env(safe-area-inset-top))] left-1/2 z-[85] -translate-x-1/2 rounded-full border border-purple-300/30 bg-[#1c0729]/95 px-4 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-xl backdrop-blur-xl"
	>
		{partySession.toastMsg}
	</div>
{/if}

{#if showPip && partySession.room}
	<!-- Draggable Floating In-App PiP Mini-Room -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		bind:this={boxEl}
		onpointerdown={handlePointerDown}
		onpointermove={handlePointerMove}
		onpointerup={handlePointerUp}
		onpointercancel={handlePointerCancel}
		style="transform: translate3d({posX}px, {posY}px, 0);"
		class="fixed top-0 left-0 z-[75] touch-none select-none overflow-hidden rounded-[22px] border border-purple-300/35 bg-[radial-gradient(circle_at_50%_15%,#3c0e57_0%,#1c0629_62%,#0f0317_100%)] text-white shadow-[0_14px_38px_rgba(0,0,0,0.68),0_0_22px_rgba(168,85,247,0.32),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-xl {partySession.seatLayout === 9
			? 'w-[176px]'
			: 'w-[154px]'} {isDragging
			? 'scale-[1.03] transition-none'
			: 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'}"
	>
		<!-- Top Mini Header Bar with Live Status + Close (X) -->
		<div
			class="flex items-center justify-between gap-1.5 border-b border-white/10 bg-black/35 px-2.5 py-1.5"
		>
			<div class="flex min-w-0 items-center gap-1.5">
				<span
					class="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-fuchsia-400 shadow-[0_0_6px_#e879f9]"
				></span>
				<span class="truncate text-[10px] font-extrabold text-purple-100">
					{partySession.room.ownerUsername}
				</span>
			</div>

			<button
				type="button"
				data-pip-action="true"
				disabled={partySession.isExiting}
				onpointerdown={(e) => e.stopPropagation()}
				onclick={handleCloseTap}
				aria-label={partySession.isOwner ? 'End party room' : 'Leave party room'}
				class="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-rose-500/80 active:scale-90 disabled:opacity-60"
			>
				{#if partySession.isExiting}
					<Loader2 class="h-3 w-3 animate-spin" />
				{:else}
					<X class="h-3 w-3" strokeWidth={2.6} />
				{/if}
			</button>
		</div>

		<!-- Live Seat Avatars Grid + Center [] Expand Box -->
		<div class="relative px-2.5 pt-2.5 pb-2.5">
			{#if partySession.seatLayout === 9 && ownerSeat}
				<div class="flex flex-col items-center gap-1.5">
					{@render miniSeatCell(ownerSeat, true)}
					<div class="grid w-full grid-cols-4 place-items-center gap-1">
						{#each nineGuestSeats as seat (seat.seatNumber)}
							{@render miniSeatCell(seat, true)}
						{/each}
					</div>
				</div>
			{:else}
				<div class="grid w-full grid-cols-3 place-items-center gap-1.5">
					{#each sixSeats as seat (seat.seatNumber)}
						{@render miniSeatCell(seat, false)}
					{/each}
				</div>
			{/if}

			<!-- Center [] Expand Button -->
			<div class="pointer-events-none absolute inset-0 flex items-center justify-center">
				<button
					type="button"
					data-pip-action="true"
					onpointerdown={(e) => e.stopPropagation()}
					onclick={(e) => {
						e.stopPropagation();
						void handleExpand();
					}}
					aria-label="Expand party room"
					class="pointer-events-auto flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-purple-200/55 bg-[#12041c]/75 text-white shadow-[0_4px_14px_rgba(0,0,0,0.75)] backdrop-blur-md transition hover:bg-fuchsia-500/70 active:scale-90"
				>
					<Maximize2 class="h-3.5 w-3.5" strokeWidth={2.5} />
				</button>
			</div>
		</div>
	</div>
{/if}

<!-- Owner End-Room Confirmation Dialog from PiP -->
<AlertDialog.Root bind:open={showOwnerEndConfirm}>
	<AlertDialog.Content
		size="sm"
		class="max-w-[330px] rounded-[26px] border border-purple-300/25 !bg-[#1a0726] p-6 text-center !text-white ring-0 select-none"
	>
		<AlertDialog.Header class="items-center text-center">
			<div
				class="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300"
			>
				<Power class="h-6 w-6" />
			</div>
			<AlertDialog.Title class="mt-2 text-base font-extrabold text-white">
				End Party Room?
			</AlertDialog.Title>
			<AlertDialog.Description class="text-xs leading-relaxed text-purple-200/70">
				Your live room will close immediately for everyone.
			</AlertDialog.Description>
		</AlertDialog.Header>

		<AlertDialog.Footer class="mt-4 grid grid-cols-2 gap-2.5 sm:space-x-0">
			<AlertDialog.Cancel
				disabled={partySession.isExiting}
				class="m-0 h-11 rounded-2xl border border-white/15 !bg-white/10 text-xs font-bold !text-white hover:!bg-white/15"
			>
				Cancel
			</AlertDialog.Cancel>

			<Button
				type="button"
				disabled={partySession.isExiting}
				onclick={handleConfirmOwnerEnd}
				class="h-11 rounded-2xl bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#ff2e93] text-xs font-extrabold text-white shadow-md hover:brightness-110"
			>
				{#if partySession.isExiting}
					<Loader2 class="mr-1.5 h-4 w-4 animate-spin" />
				{/if}
				<span>End Room</span>
			</Button>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
