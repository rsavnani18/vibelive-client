<script lang="ts">
	import { onMount } from 'svelte';
	import carRaceIcon from '#lib/assets/games/car-race.png';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';

	let {
		visible = false,
		onOpen
	}: {
		visible?: boolean;
		onOpen: () => void;
	} = $props();

	const BTN_SIZE = 54;
	const EDGE_MARGIN = 12;
	const TOP_MARGIN = 76;
	const BOTTOM_MARGIN = 96;
	const DRAG_THRESHOLD_PX = 10;

	let btnEl = $state<HTMLButtonElement | null>(null);
	let posX = $state(0);
	let posY = $state(0);
	let hasPositioned = $state(false);
	let isDragging = $state(false);

	let activePointerId: number | null = null;
	let dragStartClientX = 0;
	let dragStartClientY = 0;
	let dragStartPosX = 0;
	let dragStartPosY = 0;
	let didDrag = false;
	let suppressClickUntil = 0;

	function getStageBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
		if (typeof window === 'undefined') {
			return { minX: EDGE_MARGIN, maxX: EDGE_MARGIN, minY: TOP_MARGIN, maxY: TOP_MARGIN };
		}
		const size = btnEl?.offsetWidth || BTN_SIZE;
		const stageW = Math.min(window.innerWidth, 480);
		const stageLeft = Math.max(0, Math.floor((window.innerWidth - stageW) / 2));
		const minX = stageLeft + EDGE_MARGIN;
		const maxX = Math.max(minX, stageLeft + stageW - size - EDGE_MARGIN);
		const minY = TOP_MARGIN;
		const maxY = Math.max(minY, window.innerHeight - size - BOTTOM_MARGIN);
		return { minX, maxX, minY, maxY };
	}

	function clampPosition(x: number, y: number): { x: number; y: number } {
		const { minX, maxX, minY, maxY } = getStageBounds();
		return {
			x: Math.min(Math.max(minX, x), maxX),
			y: Math.min(Math.max(minY, y), maxY)
		};
	}

	function snapToNearestEdge(x: number, y: number): { x: number; y: number } {
		const { minX, maxX } = getStageBounds();
		const clamped = clampPosition(x, y);
		const midX = (minX + maxX) / 2;
		return {
			x: clamped.x < midX ? minX : maxX,
			y: clamped.y
		};
	}

	function initDefaultPosition() {
		const { maxX, maxY } = getStageBounds();
		const initial = clampPosition(maxX, maxY - 24);
		posX = initial.x;
		posY = initial.y;
		hasPositioned = true;
	}

	$effect(() => {
		if (visible) {
			if (!hasPositioned) {
				initDefaultPosition();
			} else {
				const clamped = clampPosition(posX, posY);
				posX = clamped.x;
				posY = clamped.y;
			}
		} else {
			isDragging = false;
			activePointerId = null;
			didDrag = false;
		}
	});

	onMount(() => {
		const handleResize = () => {
			if (!visible || !hasPositioned) return;
			const snapped = snapToNearestEdge(posX, posY);
			posX = snapped.x;
			posY = snapped.y;
		};
		window.addEventListener('resize', handleResize);
		return () => window.removeEventListener('resize', handleResize);
	});

	function handlePointerDown(e: PointerEvent) {
		if (e.button !== 0 && e.pointerType === 'mouse') return;
		activePointerId = e.pointerId;
		dragStartClientX = e.clientX;
		dragStartClientY = e.clientY;
		dragStartPosX = posX;
		dragStartPosY = posY;
		didDrag = false;
		isDragging = true;

		try {
			btnEl?.setPointerCapture(e.pointerId);
		} catch {
			// Ignore
		}
	}

	function handlePointerMove(e: PointerEvent) {
		if (!isDragging || activePointerId !== e.pointerId) return;
		const dx = e.clientX - dragStartClientX;
		const dy = e.clientY - dragStartClientY;

		if (!didDrag && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
			didDrag = true;
		}
		if (!didDrag) return;

		const next = clampPosition(dragStartPosX + dx, dragStartPosY + dy);
		posX = next.x;
		posY = next.y;
	}

	function handlePointerUp(e: PointerEvent) {
		if (!isDragging || activePointerId !== e.pointerId) return;
		const wasDragged = didDrag;
		activePointerId = null;
		isDragging = false;
		didDrag = false;

		if (wasDragged) {
			suppressClickUntil = Date.now() + 400;
			const snapped = snapToNearestEdge(posX, posY);
			posX = snapped.x;
			posY = snapped.y;
			void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		}
	}

	function handlePointerCancel(e: PointerEvent) {
		if (!isDragging || activePointerId !== e.pointerId) return;
		try {
			btnEl?.releasePointerCapture(e.pointerId);
		} catch {
			// Ignore
		}
		activePointerId = null;
		isDragging = false;
		didDrag = false;
		suppressClickUntil = Date.now() + 400;

		const snapped = snapToNearestEdge(posX, posY);
		posX = snapped.x;
		posY = snapped.y;
	}

	function handleClick(e: MouseEvent) {
		e.stopPropagation();
		if (Date.now() < suppressClickUntil) return;
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		onOpen();
	}
</script>

{#if visible && hasPositioned}
	<button
		bind:this={btnEl}
		type="button"
		aria-label="Open Vibe Race"
		onpointerdown={handlePointerDown}
		onpointermove={handlePointerMove}
		onpointerup={handlePointerUp}
		onpointercancel={handlePointerCancel}
		onclick={handleClick}
		oncontextmenu={(e) => e.preventDefault()}
		style="transform: translate3d({posX}px, {posY}px, 0);"
		class="fixed top-0 left-0 z-[35] flex h-[54px] w-[54px] cursor-pointer touch-none items-center justify-center rounded-full border-2 border-amber-300/80 bg-[radial-gradient(circle_at_35%_25%,#6d1b9a_0%,#350b52_58%,#190428_100%)] p-2 shadow-[0_10px_28px_rgba(0,0,0,0.65),0_0_18px_rgba(251,191,36,0.38),inset_0_1px_0_rgba(255,255,255,0.28)] backdrop-blur-md outline-none select-none {isDragging
			? 'scale-105 transition-none'
			: 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-95'}"
	>
		<img
			src={carRaceIcon}
			alt=""
			draggable="false"
			class="pointer-events-none h-9 w-9 object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.65)]"
		/>
	</button>
{/if}
