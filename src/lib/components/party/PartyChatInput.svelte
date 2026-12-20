<script lang="ts">
	import { PARTY_MAX_CHAT_LENGTH } from '#lib/party';
	import { Loader2, Send, Smile } from '@lucide/svelte';

	let {
		value = $bindable(''),
		isSending = false,
		canUseEmoji = false,
		showEmojiSheet = false,
		onOpenEmojiSheet,
		onInputFocus,
		onSend
	}: {
		value?: string;
		isSending?: boolean;
		canUseEmoji?: boolean;
		showEmojiSheet?: boolean;
		onOpenEmojiSheet: () => void;
		onInputFocus: () => void;
		onSend: () => void;
	} = $props();

	let hasText = $derived(value.trim().length > 0);
</script>

<form
	onsubmit={(e) => {
		e.preventDefault();
		onSend();
	}}
	class="flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-full border border-purple-200/18 bg-white/[0.09] pr-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_6px_20px_rgba(0,0,0,0.35)] backdrop-blur-2xl transition-all focus-within:border-fuchsia-400/60 focus-within:bg-black/55 focus-within:shadow-[0_0_0_2px_rgba(217,70,239,0.22)] {canUseEmoji
		? 'pl-1.5'
		: 'pl-3.5'}"
>
	{#if canUseEmoji}
		<button
			type="button"
			onclick={onOpenEmojiSheet}
			aria-label="Open seat emoji reactions"
			class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition active:scale-90 {showEmojiSheet
				? 'bg-fuchsia-500/25 text-fuchsia-300'
				: 'text-purple-200/75 hover:text-white'}"
		>
			<Smile class="h-[18px] w-[18px]" />
		</button>
	{/if}

	<input
		type="text"
		maxlength={PARTY_MAX_CHAT_LENGTH}
		autocomplete="off"
		placeholder="Say something..."
		bind:value
		onfocus={onInputFocus}
		class="min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] font-medium text-white placeholder:text-purple-200/45 focus:ring-0 focus:outline-none"
	/>

	{#if hasText}
		<button
			type="submit"
			disabled={isSending}
			aria-label="Send message"
			class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#ff2e93] text-white shadow-[0_4px_14px_rgba(236,72,153,0.55)] transition active:scale-90 disabled:opacity-60"
		>
			{#if isSending}
				<Loader2 class="h-3.5 w-3.5 animate-spin" />
			{:else}
				<Send class="h-3.5 w-3.5" />
			{/if}
		</button>
	{/if}
</form>
