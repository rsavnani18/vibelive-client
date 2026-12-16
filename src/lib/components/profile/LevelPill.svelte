<script lang="ts">
	import { onMount } from 'svelte';
	import {
		resolveBadgeStyle,
		syncBackendBadgeStyles,
		type BackendBadgeStyle
	} from '#lib/stores/levelBadges.svelte';
	import { Crown, Sparkles } from '@lucide/svelte';

	let {
		kind = 'rich',
		level = 0,
		badgeStyle = null
	}: {
		kind?: 'rich' | 'charm';
		level?: number;
		badgeStyle?: BackendBadgeStyle | null;
	} = $props();

	onMount(() => {
		if (!badgeStyle) {
			void syncBackendBadgeStyles();
		}
	});

	let styleCfg = $derived(resolveBadgeStyle(kind, level, badgeStyle));
	let backgroundCss = $derived(
		styleCfg.isGradient
			? `linear-gradient(135deg, ${styleCfg.bgFrom}, ${styleCfg.bgVia}, ${styleCfg.bgTo})`
			: styleCfg.bgFrom
	);
	let animatedBorderCss = $derived.by(() => {
		const cols = styleCfg.borderColors?.length
			? styleCfg.borderColors.join(', ')
			: `${styleCfg.bgFrom}, ${styleCfg.bgTo}, ${styleCfg.bgFrom}`;
		return `conic-gradient(from var(--badge-border-angle), ${cols})`;
	});
</script>

{#if styleCfg.hasGradientBorder}
	<span
		style="background: {animatedBorderCss}; box-shadow: 0 2px 12px {styleCfg.glowColor};"
		class="animate-badge-border relative inline-flex shrink-0 rounded-full p-[1.5px]"
	>
		<span
			style="background: {backgroundCss}; color: {styleCfg.textColor};"
			class="relative inline-flex items-center gap-1 overflow-hidden rounded-full px-2 py-0.5 text-[10px] font-extrabold tracking-wide"
		>
			<span
				class="animate-badge-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
			></span>
			{#if kind === 'charm'}
				<Sparkles class="relative z-10 h-2.5 w-2.5 shrink-0" />
			{:else}
				<Crown class="relative z-10 h-2.5 w-2.5 shrink-0" />
			{/if}
			<span class="relative z-10">Lv.{level}</span>
		</span>
	</span>
{:else}
	<span
		style="background: {backgroundCss}; color: {styleCfg.textColor}; border-color: {styleCfg.borderColor}; box-shadow: 0 2px 10px {styleCfg.glowColor};"
		class="relative inline-flex shrink-0 items-center gap-1 overflow-hidden rounded-full border px-2 py-0.5 text-[10px] font-extrabold tracking-wide"
	>
		{#if styleCfg.isAnimated}
			<span
				class="animate-badge-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
			></span>
		{/if}

		{#if kind === 'charm'}
			<Sparkles class="relative z-10 h-2.5 w-2.5 shrink-0" />
		{:else}
			<Crown class="relative z-10 h-2.5 w-2.5 shrink-0" />
		{/if}
		<span class="relative z-10">Lv.{level}</span>
	</span>
{/if}
