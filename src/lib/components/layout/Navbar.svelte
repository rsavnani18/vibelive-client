<script lang="ts">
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

		<!-- Right: Search Icon Button -->
		<SearchBar />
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
