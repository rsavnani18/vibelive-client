<script lang="ts">
	import LottieEmoji from '#lib/components/party/LottieEmoji.svelte';
	import { PARTY_LOTTIE_EMOJIS } from '#lib/partyEmojis';
	import { ScrollArea } from '#lib/components/ui/scroll-area';
	import * as Sheet from '#lib/components/ui/sheet';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { Sparkles, X } from '@lucide/svelte';

	let {
		open = $bindable(false),
		onSelectEmoji
	}: {
		open?: boolean;
		onSelectEmoji: (emojiId: string) => void;
	} = $props();

	function handlePick(emojiId: string) {
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		open = false;
		onSelectEmoji(emojiId);
	}
</script>

<Sheet.Root bind:open>
	<Sheet.Content
		side="bottom"
		showCloseButton={false}
		class="mx-auto flex max-h-[60dvh] w-full max-w-[480px] flex-col gap-0 rounded-t-[28px] border-t border-purple-300/25 !bg-[#180724] p-0 !text-white select-none"
	>
		<Sheet.Header class="items-center px-5 pt-2.5 pb-2">
			<span class="h-1 w-10 rounded-full bg-white/25"></span>
			<div class="mt-2.5 flex w-full items-center justify-between">
				<div class="flex items-center gap-2">
					<Sparkles class="h-4 w-4 text-fuchsia-400" />
					<Sheet.Title class="text-sm font-extrabold text-white">
						Seat Reactions
					</Sheet.Title>
				</div>
				<button
					type="button"
					onclick={() => (open = false)}
					aria-label="Close reactions"
					class="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-purple-200 transition active:scale-90"
				>
					<X class="h-4 w-4" />
				</button>
			</div>
		</Sheet.Header>

		<ScrollArea class="max-h-[46dvh] px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
			{#if open}
				<div class="grid grid-cols-4 gap-2 pt-1 pb-2">
					{#each PARTY_LOTTIE_EMOJIS as item (item.id)}
						<button
							type="button"
							onclick={() => handlePick(item.id)}
							class="flex flex-col items-center gap-1 rounded-2xl border border-white/10 bg-white/[0.05] px-1.5 py-2 transition hover:border-fuchsia-400/45 hover:bg-fuchsia-500/15 active:scale-90"
						>
							<div class="h-12 w-12">
								<LottieEmoji emojiId={item.id} loop={true} pauseWhenOffscreen={true} />
							</div>
							<span class="max-w-full truncate text-[10px] font-bold text-purple-100/85">
								{item.label}
							</span>
						</button>
					{/each}
				</div>
			{/if}
		</ScrollArea>
	</Sheet.Content>
</Sheet.Root>
