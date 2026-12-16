<script lang="ts">
	import { goto } from '$app/navigation';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { ArrowLeftRight, ChevronRight, Coins, Gem } from '@lucide/svelte';

	let {
		diamonds = 0,
		beans = 0
	}: {
		diamonds?: number;
		beans?: number;
	} = $props();

	function formatBalance(val: number): string {
		return new Intl.NumberFormat('en-US').format(val || 0);
	}

	async function navigate(href: string) {
		try {
			await Haptics.impact({ style: ImpactStyle.Light });
		} catch {
			// Browser fallback
		}
		await goto(href);
	}
</script>

<section
	class="grid grid-cols-2 divide-x divide-pink-200/70 rounded-[24px] border border-pink-200/70 bg-white/95 shadow-[0_12px_32px_rgba(255,46,147,0.09)] backdrop-blur-xl dark:divide-pink-300/15 dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
>
	<!-- Diamonds -> /profile/my-wallet-balance -->
	<button
		type="button"
		onclick={() => navigate('/profile/my-wallet-balance')}
		class="flex flex-col items-start justify-between p-4 text-left transition active:scale-[0.98]"
	>
		<div class="flex w-full items-center justify-between">
			<div class="flex items-center gap-2">
				<span
					class="flex h-7 w-7 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500 dark:text-amber-300"
				>
					<Gem class="h-4 w-4" />
				</span>
				<span class="text-xs font-bold text-zinc-600 dark:text-pink-100/85">Diamonds</span>
			</div>
			<ChevronRight class="h-4 w-4 text-zinc-400 dark:text-pink-200/45" />
		</div>

		<p class="mt-3 w-full truncate text-xl font-black tracking-tight text-zinc-900 dark:text-white">
			{formatBalance(diamonds)}
		</p>
		<span class="mt-1 text-[11px] font-medium text-zinc-400 dark:text-pink-200/55">
			Wallet ledger
		</span>
	</button>

	<!-- Beans -> /profile/my-earnings-balance -->
	<button
		type="button"
		onclick={() => navigate('/profile/my-earnings-balance')}
		class="flex flex-col items-start justify-between p-4 text-left transition active:scale-[0.98]"
	>
		<div class="flex w-full items-center justify-between">
			<div class="flex items-center gap-2">
				<span
					class="flex h-7 w-7 items-center justify-center rounded-xl bg-pink-500/15 text-[#ff2e93] dark:text-[#ff4da6]"
				>
					<Coins class="h-4 w-4" />
				</span>
				<span class="text-xs font-bold text-zinc-600 dark:text-pink-100/85">Beans</span>
			</div>
			<ChevronRight class="h-4 w-4 text-zinc-400 dark:text-pink-200/45" />
		</div>

		<p class="mt-3 w-full truncate text-xl font-black tracking-tight text-zinc-900 dark:text-white">
			{formatBalance(beans)}
		</p>
		<span
			class="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#ff2e93] dark:text-[#ff6bb5]"
		>
			<ArrowLeftRight class="h-3 w-3" />
			<span>Exchange</span>
		</span>
	</button>
</section>
