<script lang="ts">
	import { Heart, Users } from '@lucide/svelte';

	let {
		isActive = false
	}: {
		isActive?: boolean;
		user?: Record<string, unknown> | null;
	} = $props();
</script>

<div class="space-y-4">
	<!-- Section Header -->
	<div class="flex items-center justify-between px-1">
		<div class="flex items-center gap-2">
			<Heart class="h-4 w-4 text-[#ff4da6]" />
			<h2 class="text-sm font-bold tracking-wide text-white">Rooms From People You Follow</h2>
		</div>
		<span class="text-[11px] font-medium text-pink-200/55">
			{isActive ? 'Following' : ''}
		</span>
	</div>

	<!-- API Ready Container -->
	<div
		class="flex flex-col items-center justify-center rounded-[26px] border border-pink-300/15 bg-[#230613]/85 px-6 py-12 text-center shadow-[0_18px_45px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl"
	>
		<div
			class="flex h-14 w-14 items-center justify-center rounded-2xl border border-pink-400/25 bg-gradient-to-br from-[#ff2e93]/25 to-[#d81b6f]/10 text-[#ff4da6] shadow-[0_0_24px_rgba(255,46,147,0.28)]"
		>
			<Users class="h-7 w-7" />
		</div>
		<h3 class="mt-4 text-base font-bold text-white">Following Party Rooms</h3>
		<p class="mt-1.5 max-w-[260px] text-xs leading-relaxed text-pink-200/60">
			Live party rooms hosted or joined by creators you follow will show up here.
		</p>
	</div>
</div>
