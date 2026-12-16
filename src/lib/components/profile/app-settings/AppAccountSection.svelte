<script lang="ts">
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { ChevronRight, Loader2, LogOut } from '@lucide/svelte';

	let {
		isLoggingOut = false,
		onLogoutClick
	}: {
		isLoggingOut?: boolean;
		onLogoutClick: () => void;
	} = $props();

	function handleClick() {
		void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
		onLogoutClick();
	}
</script>

<section class="space-y-2">
	<h3
		class="px-1.5 text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/50"
	>
		Account
	</h3>

	<div
		class="overflow-hidden rounded-[24px] border border-pink-200/70 bg-white/95 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
	>
		<button
			type="button"
			disabled={isLoggingOut}
			onclick={handleClick}
			class="flex w-full cursor-pointer touch-manipulation items-center justify-between px-4 py-3.5 text-left transition hover:bg-rose-50/80 active:scale-[0.99] disabled:opacity-50 dark:hover:bg-rose-500/10"
		>
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300"
				>
					{#if isLoggingOut}
						<Loader2 class="h-[18px] w-[18px] animate-spin" />
					{:else}
						<LogOut class="h-[18px] w-[18px]" />
					{/if}
				</span>
				<span class="text-sm font-semibold text-rose-600 dark:text-rose-300">
					{isLoggingOut ? 'Logging out...' : 'Log Out'}
				</span>
			</div>
			<ChevronRight class="h-4 w-4 text-rose-400/70 dark:text-rose-300/50" />
		</button>
	</div>
</section>
