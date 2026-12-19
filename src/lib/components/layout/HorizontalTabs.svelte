<script lang="ts">
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { Loader2, RefreshCw } from '@lucide/svelte';
	import type { Component } from 'svelte';

	export interface TabPanel {
		id: string;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		component: Component<any>;
		props?: Record<string, unknown>;
	}

	let {
		panels,
		activeIndex = $bindable(0),
		onRefresh
	}: {
		panels: TabPanel[];
		activeIndex?: number;
		onRefresh?: () => Promise<void> | void;
	} = $props();

	const PULL_THRESHOLD = 62;
	const MAX_PULL_DISTANCE = 104;

	let viewportEl = $state<HTMLDivElement | null>(null);
	let panelEls = $state<(HTMLElement | null)[]>([]);
	let dragOffset = $state(0);
	let isDragging = $state(false);
	let swipeDirection = $state<'horizontal' | 'vertical' | null>(null);

	let pullDistance = $state(0);
	let isRefreshing = $state(false);
	let pullThresholdHapticFired = false;

	let startX = 0;
	let startY = 0;
	let startTime = 0;
	let startedAtTop = false;
	let isMouseDown = false;

	async function triggerLightHaptic() {
		try {
			await Haptics.impact({ style: ImpactStyle.Light });
		} catch {
			// Browser fallback
		}
	}

	function getActiveScrollTop(): number {
		const el = panelEls[activeIndex];
		return el ? el.scrollTop : 0;
	}

	function beginGesture(clientX: number, clientY: number) {
		startX = clientX;
		startY = clientY;
		startTime = Date.now();
		swipeDirection = null;
		dragOffset = 0;
		pullThresholdHapticFired = false;
		startedAtTop = getActiveScrollTop() <= 2;
		isDragging = true;
	}

	function moveGesture(clientX: number, clientY: number): boolean {
		if (!isDragging) return false;

		const dx = clientX - startX;
		const dy = clientY - startY;

		if (swipeDirection === null) {
			if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return false;
			swipeDirection = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
		}

		if (swipeDirection === 'horizontal') {
			const atStartEdge = activeIndex === 0 && dx > 0;
			const atEndEdge = activeIndex === panels.length - 1 && dx < 0;
			dragOffset = atStartEdge || atEndEdge ? dx * 0.25 : dx;
			return false;
		}

		// Vertical Pull-to-Refresh when at top of active tab
		if (onRefresh && !isRefreshing && startedAtTop && getActiveScrollTop() <= 2 && dy > 0) {
			const nextPull = Math.min(MAX_PULL_DISTANCE, dy * 0.48);
			pullDistance = nextPull;
			if (nextPull >= PULL_THRESHOLD && !pullThresholdHapticFired) {
				pullThresholdHapticFired = true;
				void triggerLightHaptic();
			}
			return true;
		}

		if (pullDistance > 0 && dy <= 0) {
			pullDistance = 0;
		}
		return false;
	}

	async function triggerRefresh() {
		if (!onRefresh || isRefreshing) return;
		isRefreshing = true;
		pullDistance = 52;
		const startedAt = Date.now();
		try {
			await onRefresh();
		} finally {
			const elapsed = Date.now() - startedAt;
			if (elapsed < 450) {
				await new Promise((r) => setTimeout(r, 450 - elapsed));
			}
			isRefreshing = false;
			pullDistance = 0;
		}
	}

	function endGesture() {
		if (!isDragging) return;

		if (swipeDirection === 'vertical' && pullDistance > 0) {
			const shouldRefresh = pullDistance >= PULL_THRESHOLD && Boolean(onRefresh) && !isRefreshing;
			isDragging = false;
			swipeDirection = null;
			dragOffset = 0;
			if (shouldRefresh) {
				void triggerRefresh();
			} else {
				pullDistance = 0;
			}
			return;
		}

		const width = viewportEl?.clientWidth || window.innerWidth || 360;
		const elapsed = Math.max(1, Date.now() - startTime);
		const velocity = Math.abs(dragOffset) / elapsed;

		const passedDistance = Math.abs(dragOffset) > width * 0.22;
		const passedFlick = Math.abs(dragOffset) > 36 && velocity > 0.35;

		if (swipeDirection === 'horizontal' && (passedDistance || passedFlick)) {
			if (dragOffset < 0 && activeIndex < panels.length - 1) {
				activeIndex += 1;
				void triggerLightHaptic();
			} else if (dragOffset > 0 && activeIndex > 0) {
				activeIndex -= 1;
				void triggerLightHaptic();
			}
		}

		dragOffset = 0;
		isDragging = false;
		swipeDirection = null;
	}

	$effect(() => {
		const el = viewportEl;
		if (!el) return;

		const onTouchStart = (e: TouchEvent) => {
			if (e.touches.length !== 1) return;
			beginGesture(e.touches[0].clientX, e.touches[0].clientY);
		};
		const onTouchMove = (e: TouchEvent) => {
			if (e.touches.length !== 1) return;
			const pulling = moveGesture(e.touches[0].clientX, e.touches[0].clientY);
			if (pulling && e.cancelable) {
				e.preventDefault();
			}
		};
		const onTouchEnd = () => endGesture();

		el.addEventListener('touchstart', onTouchStart, { passive: true });
		el.addEventListener('touchmove', onTouchMove, { passive: false });
		el.addEventListener('touchend', onTouchEnd, { passive: true });
		el.addEventListener('touchcancel', onTouchEnd, { passive: true });

		return () => {
			el.removeEventListener('touchstart', onTouchStart);
			el.removeEventListener('touchmove', onTouchMove);
			el.removeEventListener('touchend', onTouchEnd);
			el.removeEventListener('touchcancel', onTouchEnd);
		};
	});

	function handleMouseDown(e: MouseEvent) {
		if (e.button !== 0) return;
		isMouseDown = true;
		beginGesture(e.clientX, e.clientY);
	}

	function handleMouseMove(e: MouseEvent) {
		if (!isMouseDown) return;
		moveGesture(e.clientX, e.clientY);
	}

	function handleMouseUp() {
		if (!isMouseDown) return;
		isMouseDown = false;
		endGesture();
	}

	let pullProgress = $derived(Math.min(1, pullDistance / PULL_THRESHOLD));
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={viewportEl}
	onmousedown={handleMouseDown}
	onmousemove={handleMouseMove}
	onmouseup={handleMouseUp}
	onmouseleave={handleMouseUp}
	class="relative flex-1 overflow-hidden touch-pan-y select-none"
>
	<!-- Pull-to-Refresh Indicator -->
	{#if onRefresh && (pullDistance > 4 || isRefreshing)}
		<div
			style="transform: translate3d(-50%, {Math.max(8, pullDistance - 34)}px, 0); opacity: {isRefreshing
				? 1
				: pullProgress};"
			class="pointer-events-none absolute top-0 left-1/2 z-30 flex h-9 w-9 items-center justify-center rounded-full border border-pink-200/80 bg-white/95 text-[#ff2e93] shadow-[0_6px_20px_rgba(255,46,147,0.22)] backdrop-blur-xl transition-opacity dark:border-pink-300/25 dark:bg-[#230613]/95 dark:text-[#ff6bb5]"
		>
			{#if isRefreshing}
				<Loader2 class="h-4 w-4 animate-spin" />
			{:else}
				<RefreshCw
					class="h-4 w-4 transition-transform duration-75"
					style="transform: rotate({Math.round(pullProgress * 220)}deg);"
				/>
			{/if}
		</div>
	{/if}

	<div
		style="transform: translate3d(calc(-{activeIndex * 100}% + {dragOffset}px), {pullDistance}px, 0);"
		class="flex h-full w-full will-change-transform {isDragging &&
		(swipeDirection === 'horizontal' || pullDistance > 0)
			? 'transition-none'
			: 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'}"
	>
		{#each panels as panel, index (panel.id)}
			{@const PanelComponent = panel.component}
			<section
				bind:this={panelEls[index]}
				role="tabpanel"
				aria-hidden={activeIndex !== index}
				class="h-full w-full shrink-0 overflow-y-auto overscroll-y-contain px-4 pt-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))]"
			>
				<div class="mx-auto min-h-full w-full max-w-[480px]">
					<PanelComponent {...panel.props ?? {}} isActive={activeIndex === index} />
				</div>
			</section>
		{/each}
	</div>
</div>
