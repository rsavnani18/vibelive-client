<script lang="ts">
	import { goto } from '$app/navigation';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { Search } from '@lucide/svelte';

	async function handleSearchTap() {
		try {
			await Haptics.impact({ style: ImpactStyle.Light });
		} catch {
			// Browser fallback
		}
		await goto('/search');
	}
</script>

<button
	type="button"
	onclick={handleSearchTap}
	aria-label="Search rooms and users"
	class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-pink-200/80 bg-[#f8f5fb] text-zinc-700 transition-all duration-150 outline-none hover:border-[#ff2e93]/50 hover:text-[#ff2e93] focus-visible:ring-2 focus-visible:ring-[#ff2e93]/50 active:scale-90 dark:border-pink-300/15 dark:bg-[#32091b]/80 dark:text-pink-100/90 dark:shadow-inner dark:hover:text-white"
>
	<Search class="h-[19px] w-[19px]" strokeWidth={2.2} />
</button>
