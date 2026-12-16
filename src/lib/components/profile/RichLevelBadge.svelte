<script lang="ts">
	import { onMount } from 'svelte';
	import {
		resolveBadgeStyle,
		syncBackendBadgeStyles,
		type BackendBadgeStyle
	} from '#lib/stores/levelBadges.svelte';
	import { Crown } from '@lucide/svelte';

	let {
		level = 0,
		badgeStyle = null,
		onclick
	}: {
		level?: number;
		badgeStyle?: BackendBadgeStyle | null;
		onclick?: () => void;
	} = $props();

	onMount(() => {
		if (!badgeStyle) {
			void syncBackendBadgeStyles();
		}
	});

	let styleCfg = $derived(resolveBadgeStyle('rich', level, badgeStyle));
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
	<button
		type="button"
		{onclick}
		style="background: {animatedBorderCss}; box-shadow: 0 8px 24px {styleCfg.glowColor};"
		class="animate-badge-border relative w-full cursor-pointer touch-manipulation rounded-2xl p-[2px] text-left transition active:scale-[0.98]"
	>
		<div
			style="background: {backgroundCss}; color: {styleCfg.textColor};"
			class="relative flex w-full items-center gap-3 overflow-hidden rounded-[14px] px-3.5 py-3"
		>
			<div
				class="animate-badge-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent"
			></div>
			<div
				class="pointer-events-none absolute -right-4 -bottom-4 h-16 w-16 rotate-45 rounded-xl bg-white/10"
			></div>
			<div
				class="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-black/15 shadow-inner"
			>
				<Crown class="h-5 w-5 text-amber-200 drop-shadow-[0_0_8px_rgba(252,211,77,0.75)]" />
			</div>
			<div class="relative z-10 min-w-0">
				<p class="text-[11px] font-semibold tracking-wide opacity-85">Rich Level</p>
				<p class="mt-0.5 text-lg leading-tight font-black tracking-tight">Lv.{level}</p>
			</div>
		</div>
	</button>
{:else}
	<button
		type="button"
		{onclick}
		style="background: {backgroundCss}; color: {styleCfg.textColor}; border-color: {styleCfg.borderColor}; box-shadow: 0 8px 22px {styleCfg.glowColor};"
		class="relative flex w-full cursor-pointer touch-manipulation items-center gap-3 overflow-hidden rounded-2xl border px-3.5 py-3 text-left transition active:scale-[0.98]"
	>
		{#if styleCfg.isAnimated}
			<div
				class="animate-badge-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent"
			></div>
		{/if}

		<div
			class="pointer-events-none absolute -right-4 -bottom-4 h-16 w-16 rotate-45 rounded-xl bg-white/10"
		></div>

		<div
			class="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-black/15 shadow-inner"
		>
			<Crown class="h-5 w-5 text-amber-200 drop-shadow-[0_0_8px_rgba(252,211,77,0.65)]" />
		</div>

		<div class="relative z-10 min-w-0">
			<p class="text-[11px] font-semibold tracking-wide opacity-85">Rich Level</p>
			<p class="mt-0.5 text-lg leading-tight font-black tracking-tight">Lv.{level}</p>
		</div>
	</button>
{/if}
