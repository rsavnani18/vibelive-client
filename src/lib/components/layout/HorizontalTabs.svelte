<script lang="ts">
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import type { Component } from 'svelte';

	export interface TabPanel {
		id: string;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		component: Component<any>;
		props?: Record<string, unknown>;
	}

	let {
		panels,
		activeIndex = $bindable(0)
	}: {
		panels: TabPanel[];
		activeIndex?: number;
	} = $props();

	let viewportEl = $state<HTMLDivElement | null>(null);
	let dragOffset = $state(0);
	let isDragging = $state(false);
	let swipeDirection = $state<'horizontal' | 'vertical' | null>(null);

	let startX = 0;
	let startY = 0;
	let startTime = 0;
	let isMouseDown = false;

	async function triggerSwitchHaptic() {
		try {
			await Haptics.impact({ style: ImpactStyle.Light });
		} catch {
			// Browser fallback
		}
	}

	function beginGesture(clientX: number, clientY: number) {
		startX = clientX;
		startY = clientY;
		startTime = Date.now();
		swipeDirection = null;
		dragOffset = 0;
		isDragging = true;
	}

	function moveGesture(clientX: number, clientY: number) {
		if (!isDragging) return;

		const dx = clientX - startX;
		const dy = clientY - startY;

		if (swipeDirection === null) {
			if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
			swipeDirection = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
		}

		if (swipeDirection !== 'horizontal') return;

		const atStartEdge = activeIndex === 0 && dx > 0;
		const atEndEdge = activeIndex === panels.length - 1 && dx < 0;

		dragOffset = atStartEdge || atEndEdge ? dx * 0.25 : dx;
	}

	function endGesture() {
		if (!isDragging) return;

		const width = viewportEl?.clientWidth || window.innerWidth || 360;
		const elapsed = Math.max(1, Date.now() - startTime);
		const velocity = Math.abs(dragOffset) / elapsed;

		const passedDistance = Math.abs(dragOffset) > width * 0.22;
		const passedFlick = Math.abs(dragOffset) > 36 && velocity > 0.35;

		if (swipeDirection === 'horizontal' && (passedDistance || passedFlick)) {
			if (dragOffset < 0 && activeIndex < panels.length - 1) {
				activeIndex += 1;
				void triggerSwitchHaptic();
			} else if (dragOffset > 0 && activeIndex > 0) {
				activeIndex -= 1;
				void triggerSwitchHaptic();
			}
		}

		dragOffset = 0;
		isDragging = false;
		swipeDirection = null;
	}

	function handleTouchStart(e: TouchEvent) {
		if (e.touches.length !== 1) return;
		beginGesture(e.touches[0].clientX, e.touches[0].clientY);
	}

	function handleTouchMove(e: TouchEvent) {
		if (e.touches.length !== 1) return;
		moveGesture(e.touches[0].clientX, e.touches[0].clientY);
	}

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
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={viewportEl}
	ontouchstart={handleTouchStart}
	ontouchmove={handleTouchMove}
	ontouchend={endGesture}
	ontouchcancel={endGesture}
	onmousedown={handleMouseDown}
	onmousemove={handleMouseMove}
	onmouseup={handleMouseUp}
	onmouseleave={handleMouseUp}
	class="relative flex-1 overflow-hidden touch-pan-y select-none"
>
	<div
		style="transform: translate3d(calc(-{activeIndex * 100}% + {dragOffset}px), 0, 0);"
		class="flex h-full w-full will-change-transform {isDragging && swipeDirection === 'horizontal'
			? 'transition-none'
			: 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'}"
	>
		{#each panels as panel, index (panel.id)}
			{@const PanelComponent = panel.component}
			<section
				role="tabpanel"
				aria-hidden={activeIndex !== index}
				class="h-full w-full shrink-0 overflow-y-auto overscroll-y-contain px-4 pt-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))]"
			>
				<div class="mx-auto w-full max-w-[480px]">
					<PanelComponent {...panel.props ?? {}} isActive={activeIndex === index} />
				</div>
			</section>
		{/each}
	</div>
</div>
