<script lang="ts">
	import { goto } from '$app/navigation';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import SearchBar from '#lib/components/layout/SearchBar.svelte';

	export interface NavTab {
		id: string;
		label: string;
	}

	let {
		tabs,
		activeIndex = $bindable(0)
	}: {
		tabs: NavTab[];
		activeIndex?: number;
	} = $props();

	async function selectTab(index: number) {
		if (activeIndex === index) return;
		activeIndex = index;
		try {
			await Haptics.impact({ style: ImpactStyle.Light });
		} catch {
			// Browser fallback
		}
	}

	async function handleTrophyTap() {
		try {
			await Haptics.impact({ style: ImpactStyle.Light });
		} catch {
			// Browser fallback
		}
		await goto('/rankings');
	}
</script>

<header
	class="sticky top-0 z-30 w-full border-b border-pink-200/70 bg-white/95 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-2.5 backdrop-blur-xl select-none dark:border-pink-300/15 dark:bg-[#220512]/92"
>
	<div class="mx-auto flex w-full max-w-[480px] items-center justify-between gap-3">
		<!-- Left: Horizontal Tabs -->
		<div
			role="tablist"
			aria-label="Party room categories"
			class="no-scrollbar flex min-w-0 flex-1 items-center gap-5 overflow-x-auto"
		>
			{#each tabs as tab, index (tab.id)}
				{@const active = activeIndex === index}
				<button
					type="button"
					role="tab"
					aria-selected={active}
					onclick={() => selectTab(index)}
					class="relative flex shrink-0 flex-col items-center py-1 transition-all duration-200 outline-none active:scale-95"
				>
					<span
						class="whitespace-nowrap transition-all duration-200 {active
							? 'text-[17px] font-extrabold tracking-tight text-zinc-900 dark:text-white dark:drop-shadow-[0_0_12px_rgba(255,46,147,0.45)]'
							: 'text-[14px] font-semibold text-zinc-400 hover:text-zinc-700 dark:text-pink-200/55 dark:hover:text-pink-100/80'}"
					>
						{tab.label}
					</span>

					<!-- Active Pill Indicator -->
					<span
						class="mt-1 h-[3px] rounded-full transition-all duration-300 {active
							? 'w-6 bg-gradient-to-r from-[#ff2e93] via-[#ff4da6] to-[#ff85c8] opacity-100 shadow-[0_0_10px_#ff2e93]'
							: 'w-0 bg-transparent opacity-0'}"
					></span>
				</button>
			{/each}
		</div>

		<!-- Right: Search + Colourful Golden Trophy -->
		<div class="flex shrink-0 items-center gap-2">
			<SearchBar />

			<button
				type="button"
				onclick={handleTrophyTap}
				aria-label="Daily Car Race Ranking"
				class="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-amber-300/80 bg-gradient-to-br from-amber-50 via-yellow-50 to-orange-100/90 shadow-[0_4px_14px_rgba(245,158,11,0.28),inset_0_1px_0_rgba(255,255,255,0.9)] transition-all duration-150 outline-none hover:border-amber-400 hover:brightness-105 focus-visible:ring-2 focus-visible:ring-amber-400/60 active:scale-90 dark:border-amber-300/45 dark:from-[#4a2605] dark:via-[#3b1c06] dark:to-[#2b0f18] dark:shadow-[0_6px_18px_rgba(251,191,36,0.25),inset_0_1px_0_rgba(255,232,140,0.3)]"
			>
				<svg
					viewBox="0 0 24 24"
					aria-hidden="true"
					class="h-[22px] w-[22px] drop-shadow-[0_2px_4px_rgba(245,158,11,0.45)]"
				>
					<defs>
						<linearGradient id="homeTrophyCup" x1="0" y1="0" x2="1" y2="1">
							<stop offset="0%" stop-color="#fff4b0" />
							<stop offset="45%" stop-color="#ffc82c" />
							<stop offset="100%" stop-color="#ea580c" />
						</linearGradient>
						<linearGradient id="homeTrophyBase" x1="0" y1="0" x2="0" y2="1">
							<stop offset="0%" stop-color="#fde047" />
							<stop offset="100%" stop-color="#b45309" />
						</linearGradient>
					</defs>
					<!-- Handles -->
					<path
						d="M7 5H4.5a1.5 1.5 0 0 0-1.5 1.5v1A4.5 4.5 0 0 0 7.5 12M17 5h2.5A1.5 1.5 0 0 1 21 6.5v1A4.5 4.5 0 0 1 16.5 12"
						fill="none"
						stroke="#f59e0b"
						stroke-width="2"
						stroke-linecap="round"
					/>
					<!-- Cup -->
					<path
						d="M7 3.5h10a1 1 0 0 1 1 1V9a6 6 0 0 1-12 0V4.5a1 1 0 0 1 1-1Z"
						fill="url(#homeTrophyCup)"
						stroke="#b45309"
						stroke-width="0.9"
					/>
					<!-- Ruby Star Highlight -->
					<path
						d="M12 6.2l.8 1.65 1.8.26-1.3 1.27.3 1.8-1.6-.85-1.6.85.3-1.8-1.3-1.27 1.8-.26Z"
						fill="#ff2e93"
					/>
					<!-- Stem & Base -->
					<path d="M10.4 14.6h3.2v3h-3.2z" fill="url(#homeTrophyBase)" />
					<rect
						x="7"
						y="17.6"
						width="10"
						height="2.4"
						rx="1.2"
						fill="url(#homeTrophyBase)"
						stroke="#92400e"
						stroke-width="0.6"
					/>
					<rect x="5.5" y="19.9" width="13" height="2" rx="1" fill="#92400e" />
				</svg>
			</button>
		</div>
	</div>
</header>

<style>
	.no-scrollbar::-webkit-scrollbar {
		display: none;
	}
	.no-scrollbar {
		-ms-overflow-style: none;
		scrollbar-width: none;
	}
</style>
