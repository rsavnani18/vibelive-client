<script lang="ts">
	import type { LevelTierInfo } from '#lib/stores/levelBadges.svelte';
	import TierGemEmblem from '#lib/components/profile/level/TierGemEmblem.svelte';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { CheckCircle2, Lock } from '@lucide/svelte';

	let {
		tiers = [],
		selectedIndex = $bindable(0),
		userLevel = 0
	}: {
		tiers?: LevelTierInfo[];
		selectedIndex?: number;
		userLevel?: number;
	} = $props();

	let viewportEl = $state<HTMLDivElement | null>(null);
	let pillRefs = $state<(HTMLButtonElement | null)[]>([]);
	let dragOffset = $state(0);
	let isDragging = $state(false);
	let swipeAxis = $state<'horizontal' | 'vertical' | null>(null);

	let startX = 0;
	let startY = 0;
	let startTime = 0;
	let isMouseDown = false;

	// Automatically center active tier pill in bottom horizontal strip when changed via swipe or tab switch
	$effect(() => {
		const idx = selectedIndex;
		const el = pillRefs[idx];
		if (el) {
			el.scrollIntoView({
				behavior: 'smooth',
				inline: 'center',
				block: 'nearest'
			});
		}
	});

	function selectTier(idx: number) {
		if (idx < 0 || idx >= tiers.length || idx === selectedIndex) return;
		selectedIndex = idx;
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
	}

	function beginSwipe(x: number, y: number) {
		startX = x;
		startY = y;
		startTime = Date.now();
		swipeAxis = null;
		dragOffset = 0;
		isDragging = true;
	}

	function moveSwipe(x: number, y: number) {
		if (!isDragging) return;
		const dx = x - startX;
		const dy = y - startY;

		if (swipeAxis === null) {
			if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
			swipeAxis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
		}

		if (swipeAxis !== 'horizontal') return;

		const atStartEdge = selectedIndex === 0 && dx > 0;
		const atEndEdge = selectedIndex === tiers.length - 1 && dx < 0;
		dragOffset = atStartEdge || atEndEdge ? dx * 0.25 : dx;
	}

	function endSwipe() {
		if (!isDragging) return;

		const width = viewportEl?.clientWidth || window.innerWidth || 360;
		const elapsed = Math.max(1, Date.now() - startTime);
		const velocity = Math.abs(dragOffset) / elapsed;

		const passedDistance = Math.abs(dragOffset) > width * 0.2;
		const passedFlick = Math.abs(dragOffset) > 32 && velocity > 0.32;

		if (swipeAxis === 'horizontal' && (passedDistance || passedFlick)) {
			if (dragOffset < 0 && selectedIndex < tiers.length - 1) {
				selectedIndex += 1;
				void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
			} else if (dragOffset > 0 && selectedIndex > 0) {
				selectedIndex -= 1;
				void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
			}
		}

		dragOffset = 0;
		isDragging = false;
		swipeAxis = null;
	}

	function handleTouchStart(e: TouchEvent) {
		if (e.touches.length !== 1) return;
		beginSwipe(e.touches[0].clientX, e.touches[0].clientY);
	}

	function handleTouchMove(e: TouchEvent) {
		if (e.touches.length !== 1) return;
		moveSwipe(e.touches[0].clientX, e.touches[0].clientY);
	}

	function handleMouseDown(e: MouseEvent) {
		if (e.button !== 0) return;
		isMouseDown = true;
		beginSwipe(e.clientX, e.clientY);
	}

	function handleMouseMove(e: MouseEvent) {
		if (!isMouseDown) return;
		moveSwipe(e.clientX, e.clientY);
	}

	function handleMouseUp() {
		if (!isMouseDown) return;
		isMouseDown = false;
		endSwipe();
	}
</script>

{#if tiers.length > 0}
	<section class="flex flex-col items-center pt-2 pb-1 text-center">
		<!-- Horizontal Swipeable Tier Showcase Carousel -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			bind:this={viewportEl}
			ontouchstart={handleTouchStart}
			ontouchmove={handleTouchMove}
			ontouchend={endSwipe}
			ontouchcancel={endSwipe}
			onmousedown={handleMouseDown}
			onmousemove={handleMouseMove}
			onmouseup={handleMouseUp}
			onmouseleave={handleMouseUp}
			class="relative w-full cursor-grab overflow-hidden touch-pan-y active:cursor-grabbing"
		>
			<div
				style="transform: translate3d(calc(-{selectedIndex * 100}% + {dragOffset}px), 0, 0);"
				class="flex w-full will-change-transform {isDragging && swipeAxis === 'horizontal'
					? 'transition-none'
					: 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'}"
			>
				{#each tiers as tier (tier.id)}
					{@const isUnlocked = userLevel >= tier.minLevel}
					<div class="flex w-full shrink-0 flex-col items-center px-4 pt-2 pb-1">
						<TierGemEmblem styleCfg={tier.badge} size="lg" />

						<h2 class="mt-2.5 text-2xl font-black tracking-tight text-zinc-900 dark:text-white">
							{tier.name}
						</h2>

						<p class="mt-0.5 text-xs font-semibold text-zinc-500 dark:text-pink-200/70">
							{tier.subtitle} &bull;
							{tier.minLevel === tier.maxLevel
								? `Lv.${tier.minLevel}`
								: `Lv.${tier.minLevel} - Lv.${tier.maxLevel}`}
						</p>

						<div class="mt-2.5">
							{#if isUnlocked}
								<span
									class="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/12 px-3 py-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-300"
								>
									<CheckCircle2 class="h-3.5 w-3.5" />
									<span>Unlocked</span>
								</span>
							{:else}
								<span
									class="inline-flex items-center gap-1.5 rounded-full border border-zinc-300/70 bg-white/80 px-3 py-1 text-[11px] font-bold text-zinc-600 dark:border-white/15 dark:bg-white/10 dark:text-pink-100/85"
								>
									<Lock class="h-3 w-3" />
									<span>Unlocks at Lv.{tier.minLevel}</span>
								</span>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		</div>

		<!-- Bottom Horizontal Scrollable & Touch-Selectable Tier Stepper -->
		<div class="mt-4 w-full overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
			<div class="mx-auto flex w-max items-center gap-2 px-3">
				{#each tiers as tier, idx (tier.id)}
					{@const active = idx === selectedIndex}
					{@const unlocked = userLevel >= tier.minLevel}
					<button
						bind:this={pillRefs[idx]}
						type="button"
						onclick={() => selectTier(idx)}
						class="flex min-w-[82px] cursor-pointer touch-manipulation flex-col items-center rounded-2xl border px-2.5 py-2 transition active:scale-95 {active
							? 'border-[#ff2e93] bg-white shadow-[0_8px_20px_rgba(255,46,147,0.22)] dark:border-pink-400/60 dark:bg-white/14'
							: 'border-transparent bg-white/55 opacity-75 hover:opacity-100 dark:bg-white/5'}"
					>
						<span
							style="background: {tier.badge.bgFrom};"
							class="h-3 w-3 rotate-45 rounded-[3px] border border-white/70 shadow-sm transition-transform {active
								? 'scale-125'
								: ''}"
						></span>
						<span
							class="mt-1.5 text-[11px] font-extrabold {active
								? 'text-zinc-900 dark:text-white'
								: 'text-zinc-600 dark:text-pink-200/75'}"
						>
							{tier.minLevel === tier.maxLevel
								? `Lv.${tier.minLevel}`
								: `Lv.${tier.minLevel}-${tier.maxLevel}`}
						</span>
						<span
							class="text-[9px] font-semibold {unlocked
								? 'text-emerald-600 dark:text-emerald-300'
								: 'text-zinc-400 dark:text-pink-200/45'}"
						>
							{unlocked ? 'Unlocked' : 'Locked'}
						</span>
					</button>
				{/each}
			</div>
		</div>
	</section>
{/if}
