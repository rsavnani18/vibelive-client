<script lang="ts">
	import type { LevelSlabItem, LevelTierInfo } from '#lib/stores/levelBadges.svelte';
	import LevelPill from '#lib/components/profile/LevelPill.svelte';
	import { Check } from '@lucide/svelte';

	let {
		slabs = [],
		selectedTier,
		kind = 'rich',
		userLevel = 0
	}: {
		slabs?: LevelSlabItem[];
		selectedTier: LevelTierInfo;
		kind?: 'rich' | 'charm';
		userLevel?: number;
	} = $props();

	let showAll = $state(false);

	let visibleSlabs = $derived.by(() => {
		if (showAll || selectedTier.minLevel === 0) return slabs;
		return slabs.filter(
			(s) => s.level >= selectedTier.minLevel && s.level <= selectedTier.maxLevel
		);
	});

	function formatCoins(val: number): string {
		return new Intl.NumberFormat('en-IN').format(val);
	}
</script>

<section
	class="rounded-[26px] border border-pink-200/75 bg-white/95 p-4 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
>
	<div class="flex items-center justify-between gap-2">
		<h3 class="text-sm font-extrabold tracking-tight text-zinc-900 dark:text-white">
			{showAll || selectedTier.minLevel === 0
				? 'All Level Slabs'
				: `Tier Table • Lv.${selectedTier.minLevel}-${selectedTier.maxLevel}`}
		</h3>

		<button
			type="button"
			onclick={() => (showAll = !showAll)}
			class="cursor-pointer rounded-full border border-pink-200 bg-pink-50 px-3 py-1 text-[11px] font-bold text-[#ff2e93] transition active:scale-95 dark:border-pink-300/20 dark:bg-white/10 dark:text-pink-100"
		>
			{showAll ? 'Current Tier' : `All (${slabs.length})`}
		</button>
	</div>

	<div class="mt-3 divide-y divide-pink-100/80 dark:divide-white/8">
		{#each visibleSlabs as item (item.level)}
			{@const reached = userLevel >= item.level}
			{@const isCurrent = userLevel === item.level}
			<div
				class="flex items-center justify-between gap-3 py-3 {isCurrent
					? '-mx-2 rounded-xl bg-pink-50/80 px-2 dark:bg-[#ff2e93]/14'
					: ''}"
			>
				<div class="flex min-w-0 items-center gap-3">
					<LevelPill {kind} level={item.level} badgeStyle={item.badge} />
					<div class="min-w-0">
						<div class="flex items-center gap-1.5">
							<p class="text-xs font-extrabold text-zinc-900 dark:text-white">
								Level {item.level}
							</p>
							{#if reached}
								<span
									class="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
								>
									<Check class="h-2.5 w-2.5 stroke-[3]" />
								</span>
							{/if}
						</div>
						<p class="truncate text-[11px] font-medium text-zinc-500 dark:text-pink-200/55">
							{item.tierName}
						</p>
					</div>
				</div>

				<span class="shrink-0 font-mono text-xs font-extrabold text-zinc-800 dark:text-pink-100">
					{formatCoins(item.requiredCoins)}
				</span>
			</div>
		{/each}
	</div>
</section>
