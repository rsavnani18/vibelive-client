<script lang="ts">
	import { MapPin, Navigation } from '@lucide/svelte';

	interface BasicUser {
		city?: string;
		country?: string;
	}

	let {
		isActive = false,
		user = null
	}: {
		isActive?: boolean;
		user?: BasicUser | null;
	} = $props();

	let locationText = $derived(
		user ? [user.city, user.country].filter((v) => v && v.trim() !== '').join(', ') : ''
	);
</script>

<div class="space-y-4">
	<!-- Section Header -->
	<div class="flex items-center justify-between px-1">
		<div class="flex items-center gap-2">
			<MapPin class="h-4 w-4 text-[#ff2e93]" />
			<h2 class="text-sm font-bold tracking-wide text-white">Nearby Party Rooms</h2>
		</div>
		{#if locationText}
			<span
				class="max-w-[150px] truncate rounded-full border border-pink-300/15 bg-white/5 px-2.5 py-0.5 text-[10px] font-medium text-pink-200/75"
			>
				{locationText}
			</span>
		{:else if isActive}
			<span class="text-[11px] font-medium text-pink-200/55">Local</span>
		{/if}
	</div>

	<!-- API Ready Container -->
	<div
		class="flex flex-col items-center justify-center rounded-[26px] border border-pink-300/15 bg-[#230613]/85 px-6 py-12 text-center shadow-[0_18px_45px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl"
	>
		<div
			class="flex h-14 w-14 items-center justify-center rounded-2xl border border-pink-400/25 bg-gradient-to-br from-[#ff2e93]/25 to-[#d81b6f]/10 text-[#ff4da6] shadow-[0_0_24px_rgba(255,46,147,0.28)]"
		>
			<Navigation class="h-7 w-7" />
		</div>
		<h3 class="mt-4 text-base font-bold text-white">Discover Nearby Rooms</h3>
		<p class="mt-1.5 max-w-[260px] text-xs leading-relaxed text-pink-200/60">
			{#if locationText}
				Active rooms around {locationText} will appear here once nearby rooms go live.
			{:else}
				Active party rooms near your location will appear here.
			{/if}
		</p>
	</div>
</div>
