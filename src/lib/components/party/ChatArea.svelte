<script lang="ts">
	import { ScrollArea } from '#lib/components/ui/scroll-area';
	import type { PartyChatMessage } from '#lib/party';
	import { Gift } from '@lucide/svelte';

	let {
		messages = []
	}: {
		messages?: PartyChatMessage[];
	} = $props();

	let viewportEl = $state<HTMLElement | null>(null);

	$effect(() => {
		const count = messages.length;
		void count;
		queueMicrotask(() => {
			if (!viewportEl) return;
			viewportEl.scrollTo({ top: viewportEl.scrollHeight, behavior: 'smooth' });
		});
	});
</script>

<div class="relative z-10 mx-auto min-h-0 w-full max-w-[480px] flex-1 px-3 pt-1 pb-1.5">
	<ScrollArea bind:viewportRef={viewportEl} class="h-full w-full">
		<div class="flex min-h-full flex-col justify-end gap-1.5 pt-2 pb-1 pr-1">
			{#each messages as msg (msg.id)}
				{#if msg.type === 'admin'}
					<div
						class="max-w-[92%] self-start rounded-2xl border border-amber-400/25 bg-black/45 px-3 py-2 text-xs leading-relaxed text-amber-100/95 backdrop-blur-md"
					>
						<span class="font-extrabold text-amber-300">Admin:</span>
						{msg.text}
					</div>
				{:else if msg.type === 'gift'}
					<div
						class="inline-flex max-w-[92%] self-start items-center gap-1.5 rounded-2xl border border-fuchsia-400/35 bg-gradient-to-r from-[#ff2e93]/28 to-amber-500/24 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-md"
					>
						<Gift class="h-3.5 w-3.5 shrink-0 text-amber-300" />
						<span class="break-words">{msg.text}</span>
					</div>
				{:else if msg.type === 'game'}
					<div
						class="max-w-[92%] self-start rounded-2xl border border-emerald-400/35 bg-emerald-500/18 px-3 py-1.5 text-xs font-bold text-emerald-200 backdrop-blur-md"
					>
						{msg.text}
					</div>
				{:else if msg.type === 'system'}
					<div
						class="max-w-[90%] self-start rounded-xl bg-white/10 px-2.5 py-1 text-[11px] font-medium text-purple-100/75"
					>
						{msg.text}
					</div>
				{:else}
					<div
						class="max-w-[90%] self-start rounded-2xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs leading-snug text-white backdrop-blur-md"
					>
						<span
							class="mr-1 inline-flex rounded-full bg-gradient-to-r from-purple-500 to-amber-400 px-1.5 py-[1px] align-middle text-[9px] font-black text-[#1c0726]"
						>
							Lv.{msg.senderRichLevel}
						</span>
						<span class="mr-1 font-extrabold text-fuchsia-300">
							{msg.senderName}:
						</span>
						<span class="break-words text-white/95">{msg.text}</span>
					</div>
				{/if}
			{/each}
		</div>
	</ScrollArea>
</div>
