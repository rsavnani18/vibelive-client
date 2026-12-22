<script lang="ts">
	import { goto } from '$app/navigation';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { ChevronRight, Gift } from '@lucide/svelte';

	export interface ReceivedGiftItem {
		id: string;
		name: string;
		imageUrl: string;
		count: number;
	}

	let {
		gifts = [],
		href = '/profile/my-profile/my-gifts-wall',
		readonly = false
	}: {
		gifts?: ReceivedGiftItem[];
		href?: string;
		readonly?: boolean;
	} = $props();

	let canNavigate = $derived(!readonly && Boolean(href));

	function formatCount(val: number): string {
		return Math.max(0, Math.floor(Number(val) || 0)).toLocaleString('en-IN');
	}

	async function openGiftsWall() {
		if (!canNavigate) return;
		try {
			await Haptics.impact({ style: ImpactStyle.Light });
		} catch {
			// Browser fallback
		}
		await goto(href);
	}
</script>

<section class="space-y-3">
	<!-- Section Header -->
	{#if !canNavigate}
		<div class="flex w-full items-center justify-between py-1">
			<h3 class="text-[15px] font-extrabold tracking-tight text-zinc-900 dark:text-white">
				Gift Received
			</h3>
		</div>
	{:else}
		<button
			type="button"
			onclick={openGiftsWall}
			class="flex w-full cursor-pointer items-center justify-between py-1 text-left transition active:opacity-75"
		>
			<h3 class="text-[15px] font-extrabold tracking-tight text-zinc-900 dark:text-white">
				Gift Received
			</h3>
			<span
				class="flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 transition hover:bg-pink-50 hover:text-[#ff2e93] dark:text-pink-200/65 dark:hover:bg-white/10 dark:hover:text-white"
			>
				<ChevronRight class="h-5 w-5" />
			</span>
		</button>
	{/if}

	{#if gifts.length > 0}
		<div class="grid grid-cols-4 gap-3">
			{#each gifts.slice(0, 8) as gift (gift.id)}
				<button
					type="button"
					disabled={!canNavigate}
					onclick={openGiftsWall}
					class="flex flex-col items-center rounded-2xl border border-pink-100/80 bg-pink-50/40 px-2 py-2.5 transition {canNavigate
						? 'cursor-pointer active:scale-95'
						: 'cursor-default'} dark:border-pink-300/15 dark:bg-[#2d0818]/80"
				>
					<div class="flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl">
						{#if gift.imageUrl}
							<img
								src={gift.imageUrl}
								alt={gift.name}
								draggable="false"
								class="h-12 w-12 object-contain"
							/>
						{:else}
							<Gift class="h-7 w-7 text-[#ff4da6]" />
						{/if}
					</div>
					<span
						class="mt-1.5 max-w-full truncate text-[10px] font-semibold text-zinc-600 dark:text-pink-100/75"
					>
						{gift.name}
					</span>
					<span class="mt-0.5 text-xs font-extrabold text-zinc-800 tabular-nums dark:text-white">
						x{formatCount(gift.count)}
					</span>
				</button>
			{/each}
		</div>
	{:else}
		<div
			class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-pink-200 bg-pink-50/40 px-4 py-7 text-center dark:border-pink-300/20 dark:bg-[#230613]/60"
		>
			<div
				class="flex h-11 w-11 items-center justify-center rounded-2xl bg-pink-100 text-[#ff2e93] dark:bg-[#ff2e93]/15 dark:text-[#ff5ca8]"
			>
				<Gift class="h-5 w-5" />
			</div>
			<p class="mt-2.5 text-xs font-bold text-zinc-800 dark:text-white">No gifts received yet</p>
			<p class="mt-0.5 text-[11px] text-zinc-500 dark:text-pink-200/55">
				Gifts sent in live rooms will appear on this gift wall.
			</p>
		</div>
	{/if}
</section>
