<script lang="ts">
	import { Gift } from '@lucide/svelte';

	let { onClick }: { onClick: () => void } = $props();
</script>

<button
	type="button"
	onclick={onClick}
	aria-label="Open gifts"
	class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#a855f7] via-[#ff2e93] to-amber-400 text-white shadow-[0_6px_18px_rgba(255,46,147,0.48)] transition hover:brightness-110 active:scale-90"
>
	<Gift class="h-[18px] w-[18px]" />
</button>
