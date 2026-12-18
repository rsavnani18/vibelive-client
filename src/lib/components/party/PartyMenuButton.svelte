<script lang="ts">
	import { LayoutGrid } from '@lucide/svelte';

	let { onClick }: { onClick: () => void } = $props();
</script>

<button
	type="button"
	onclick={onClick}
	aria-label="Open room menu"
	class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/14 bg-white/[0.08] text-white/90 shadow-sm backdrop-blur-xl transition hover:border-purple-300/35 active:scale-90"
>
	<LayoutGrid class="h-[18px] w-[18px]" />
</button>
