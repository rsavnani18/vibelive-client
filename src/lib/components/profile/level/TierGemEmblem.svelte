<script lang="ts">
	import type { BackendBadgeStyle } from '#lib/stores/levelBadges.svelte';

	let {
		styleCfg,
		size = 'lg'
	}: {
		styleCfg: BackendBadgeStyle;
		size?: 'sm' | 'md' | 'lg';
	} = $props();

	let uidSuffix = $derived(`${styleCfg.kind}-${styleCfg.emblemVariant}-${size}`);
	let hasWings = $derived(
		['crimson', 'gold', 'obsidian', 'emperor', 'astral', 'orchid', 'rosegold', 'empress', 'platinum', 'goddess'].includes(
			styleCfg.emblemVariant
		)
	);
	let hasCrown = $derived(
		['gold', 'obsidian', 'emperor', 'astral', 'orchid', 'rosegold', 'empress', 'platinum', 'goddess'].includes(
			styleCfg.emblemVariant
		)
	);
	let isHeartGem = $derived(styleCfg.kind === 'charm');
	let dimClass = $derived(
		size === 'sm' ? 'h-6 w-6' : size === 'md' ? 'h-11 w-11' : 'h-28 w-28'
	);
</script>

<div class="relative inline-flex items-center justify-center {dimClass}">
	{#if size === 'lg'}
		<div
			style="background: radial-gradient(circle, {styleCfg.glowColor} 0%, transparent 70%);"
			class="pointer-events-none absolute -inset-4 rounded-full blur-xl"
		></div>
	{/if}

	<svg viewBox="0 0 120 120" class="relative z-10 h-full w-full overflow-visible drop-shadow-md">
		<defs>
			<linearGradient id="gem-main-{uidSuffix}" x1="15%" y1="10%" x2="85%" y2="90%">
				<stop offset="0%" stop-color={styleCfg.bgTo} />
				<stop offset="50%" stop-color={styleCfg.bgVia} />
				<stop offset="100%" stop-color={styleCfg.bgFrom} />
			</linearGradient>
			<linearGradient id="gem-wing-{uidSuffix}" x1="0%" y1="0%" x2="100%" y2="100%">
				<stop offset="0%" stop-color="#FDE68A" />
				<stop offset="100%" stop-color="#D97706" />
			</linearGradient>
		</defs>

		{#if size === 'lg' && hasCrown}
			<circle
				cx="60"
				cy="62"
				r="50"
				fill="none"
				stroke={styleCfg.borderColor}
				stroke-width="1"
				stroke-dasharray="4 4"
				opacity="0.7"
			/>
		{/if}

		<!-- Royal Wings (Higher Tiers) -->
		{#if hasWings}
			<path
				d="M28 52 L6 42 L14 58 L8 68 L30 70 Z"
				fill="url(#gem-wing-{uidSuffix})"
				opacity="0.92"
			/>
			<path
				d="M92 52 L114 42 L106 58 L112 68 L90 70 Z"
				fill="url(#gem-wing-{uidSuffix})"
				opacity="0.92"
			/>
		{/if}

		<!-- Sovereign Crown -->
		{#if hasCrown}
			<path
				d="M42 26 L47 14 L60 22 L73 14 L78 26 Z"
				fill="url(#gem-wing-{uidSuffix})"
				stroke="#FFFBEB"
				stroke-width="1.2"
			/>
		{/if}

		<!-- Core Gem Silhouette (Heart Crystal for Charm, Royal Octagon/Diamond for Rich) -->
		{#if isHeartGem}
			<path
				d="M60 98 C60 98 22 72 22 46 C22 33 32 25 43 25 C51 25 57 30 60 36 C63 30 69 25 77 25 C88 25 98 33 98 46 C98 72 60 98 60 98 Z"
				fill="url(#gem-main-{uidSuffix})"
				stroke="#FFFFFF"
				stroke-width="2.2"
				stroke-opacity="0.85"
			/>
			<!-- Inner Facets -->
			<path
				d="M60 36 L43 52 L60 94 L77 52 Z"
				fill="#FFFFFF"
				opacity="0.22"
			/>
			<path
				d="M32 42 L43 52 L60 36 L44 28 Z"
				fill="#FFFFFF"
				opacity="0.32"
			/>
		{:else}
			<polygon
				points="60,18 92,38 92,76 60,102 28,76 28,38"
				fill="url(#gem-main-{uidSuffix})"
				stroke="#FFFFFF"
				stroke-width="2.2"
				stroke-opacity="0.85"
			/>
			<!-- Inner Diamond Facets -->
			<polygon
				points="60,28 80,44 80,70 60,90 40,70 40,44"
				fill="#FFFFFF"
				opacity="0.18"
			/>
			<polygon
				points="60,18 80,44 60,56 40,44"
				fill="#FFFFFF"
				opacity="0.34"
			/>
		{/if}

		<!-- Sparkle Star -->
		<path
			d="M84 26 L86 32 L92 34 L86 36 L84 42 L82 36 L76 34 L82 32 Z"
			fill="#FFFFFF"
			opacity="0.92"
		/>
	</svg>
</div>
