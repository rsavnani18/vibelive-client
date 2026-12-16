<script lang="ts">
	import type { LevelTierInfo } from '#lib/stores/levelBadges.svelte';
	import AvatarFrame from '#lib/components/profile/AvatarFrame.svelte';
	import LevelPill from '#lib/components/profile/LevelPill.svelte';
	import RichLevelBadge from '#lib/components/profile/RichLevelBadge.svelte';
	import CharmLevelBadge from '#lib/components/profile/CharmLevelBadge.svelte';
	import TierGemEmblem from '#lib/components/profile/level/TierGemEmblem.svelte';

	let {
		tier,
		kind = 'rich',
		username = 'VibeLive User',
		avatarUrl = ''
	}: {
		tier: LevelTierInfo;
		kind?: 'rich' | 'charm';
		username?: string;
		avatarUrl?: string;
	} = $props();

	let bannerBg = $derived(
		`linear-gradient(90deg, ${tier.badge.bgFrom}, ${tier.badge.bgVia}66, transparent)`
	);
</script>

<section
	class="rounded-[26px] border border-pink-200/75 bg-white/95 p-4 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
>
	<h3 class="text-sm font-extrabold tracking-tight text-zinc-900 dark:text-white">
		{tier.name} Identity &bull;
		{tier.minLevel === tier.maxLevel
			? `Lv.${tier.minLevel}`
			: `Lv.${tier.minLevel}-${tier.maxLevel}`}
	</h3>

	<div class="mt-3.5 flex items-center justify-between gap-3">
		<div class="min-w-0 flex-1">
			{#if kind === 'charm'}
				<CharmLevelBadge level={tier.maxLevel} badgeStyle={tier.badge} />
			{:else}
				<RichLevelBadge level={tier.maxLevel} badgeStyle={tier.badge} />
			{/if}
		</div>

		<div class="flex flex-col items-center gap-1.5">
			<LevelPill {kind} level={tier.maxLevel} badgeStyle={tier.badge} />
			<span class="text-[10px] font-semibold text-zinc-400 dark:text-pink-200/50">Chat Pill</span>
		</div>

		<div class="shrink-0">
			<AvatarFrame {avatarUrl} {username} size="sm" />
		</div>
	</div>

	<!-- Room Entry Banner Preview -->
	<div
		style="background: {bannerBg}; border-color: {tier.badge.borderColor};"
		class="relative mt-3.5 flex items-center gap-2.5 overflow-hidden rounded-full border px-3 py-1.5"
	>
		{#if tier.badge.isAnimated}
			<div
				class="animate-badge-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent"
			></div>
		{/if}
		<TierGemEmblem styleCfg={tier.badge} size="sm" />
		<p class="relative z-10 truncate text-xs font-bold text-zinc-900 dark:text-white">
			{username || 'VibeLive User'} &bull; Lv.{tier.maxLevel} entered the room
		</p>
	</div>
</section>
