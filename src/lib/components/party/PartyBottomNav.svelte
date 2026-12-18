<script lang="ts">
	import PartyAudioIndicators from '#lib/components/party/PartyAudioIndicators.svelte';
	import PartyChatInput from '#lib/components/party/PartyChatInput.svelte';
	import PartyGiftButton from '#lib/components/party/PartyGiftButton.svelte';
	import PartyMenuButton from '#lib/components/party/PartyMenuButton.svelte';
	import { PARTY_MAX_CHAT_LENGTH, type PartySeatState } from '#lib/party';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';

	let {
		mySeat = null,
		speakerMuted = false,
		isLocalSpeaking = false,
		chatDraft = $bindable(''),
		isSendingChat = false,
		showEmojiPicker = $bindable(false),
		onToggleMic,
		onToggleSpeaker,
		onSendChat,
		onOpenMenu,
		onOpenGift
	}: {
		mySeat?: PartySeatState | null;
		speakerMuted?: boolean;
		isLocalSpeaking?: boolean;
		chatDraft?: string;
		isSendingChat?: boolean;
		showEmojiPicker?: boolean;
		onToggleMic: () => void;
		onToggleSpeaker: () => void;
		onSendChat: () => void;
		onOpenMenu: () => void;
		onOpenGift: () => void;
	} = $props();

	let emojiPickerHostEl = $state<HTMLDivElement | null>(null);

	$effect(() => {
		if (!showEmojiPicker || !emojiPickerHostEl) return;

		let pickerEl: HTMLElement | null = null;
		let disposed = false;

		const handleEmojiSelect = (event: Event) => {
			const customEvt = event as CustomEvent<{ unicode?: string }>;
			const emoji = customEvt.detail?.unicode;
			if (!emoji) return;
			chatDraft = `${chatDraft}${emoji}`.slice(0, PARTY_MAX_CHAT_LENGTH);
			void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		};

		(async () => {
			await import('emoji-picker-element');
			if (disposed || !emojiPickerHostEl) return;

			emojiPickerHostEl.innerHTML = '';
			pickerEl = document.createElement('emoji-picker');
			pickerEl.className = 'dark w-full';
			pickerEl.style.width = '100%';
			pickerEl.style.height = '240px';
			pickerEl.style.setProperty('--border-radius', '20px');
			pickerEl.style.setProperty('--border-color', 'transparent');
			pickerEl.style.setProperty('--background', '#190726');
			pickerEl.style.setProperty('--input-border-radius', '12px');
			pickerEl.addEventListener('emoji-click', handleEmojiSelect);
			emojiPickerHostEl.appendChild(pickerEl);
		})();

		return () => {
			disposed = true;
			pickerEl?.removeEventListener('emoji-click', handleEmojiSelect);
		};
	});
</script>

<!-- Emoji Picker Drawer -->
{#if showEmojiPicker}
	<div class="relative z-30 mx-auto w-full max-w-[480px] px-3 pb-2">
		<div
			bind:this={emojiPickerHostEl}
			class="overflow-hidden rounded-[22px] border border-purple-300/20 bg-[#190726] shadow-2xl"
		></div>
	</div>
{/if}

<footer
	class="relative z-20 mx-auto flex w-full max-w-[480px] shrink-0 items-center gap-2 px-3 pt-1.5 pb-[max(0.85rem,env(safe-area-inset-bottom))]"
>
	<PartyAudioIndicators
		{mySeat}
		{speakerMuted}
		{isLocalSpeaking}
		{onToggleMic}
		{onToggleSpeaker}
	/>

	<PartyChatInput
		bind:value={chatDraft}
		isSending={isSendingChat}
		{showEmojiPicker}
		onToggleEmoji={() => {
			showEmojiPicker = !showEmojiPicker;
			void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		}}
		onInputFocus={() => (showEmojiPicker = false)}
		onSend={onSendChat}
	/>

	<div class="flex shrink-0 items-center gap-1.5">
		<PartyMenuButton
			onClick={() => {
				showEmojiPicker = false;
				onOpenMenu();
			}}
		/>
		<PartyGiftButton
			onClick={() => {
				showEmojiPicker = false;
				onOpenGift();
			}}
		/>
	</div>
</footer>
