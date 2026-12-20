<script lang="ts">
	import PartyAudioIndicators from '#lib/components/party/PartyAudioIndicators.svelte';
	import PartyChatInput from '#lib/components/party/PartyChatInput.svelte';
	import PartyGiftButton from '#lib/components/party/PartyGiftButton.svelte';
	import PartyMenuButton from '#lib/components/party/PartyMenuButton.svelte';
	import type { PartySeatState } from '#lib/party';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';

	let {
		mySeat = null,
		speakerMuted = false,
		isLocalSpeaking = false,
		chatDraft = $bindable(''),
		isSendingChat = false,
		showEmojiSheet = false,
		onToggleMic,
		onToggleSpeaker,
		onOpenEmojiSheet,
		onCloseEmojiSheet,
		onSendChat,
		onOpenMenu,
		onOpenGift
	}: {
		mySeat?: PartySeatState | null;
		speakerMuted?: boolean;
		isLocalSpeaking?: boolean;
		chatDraft?: string;
		isSendingChat?: boolean;
		showEmojiSheet?: boolean;
		onToggleMic: () => void;
		onToggleSpeaker: () => void;
		onOpenEmojiSheet: () => void;
		onCloseEmojiSheet: () => void;
		onSendChat: () => void;
		onOpenMenu: () => void;
		onOpenGift: () => void;
	} = $props();
</script>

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
		canUseEmoji={Boolean(mySeat)}
		{showEmojiSheet}
		onOpenEmojiSheet={() => {
			void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
			onOpenEmojiSheet();
		}}
		onInputFocus={onCloseEmojiSheet}
		onSend={onSendChat}
	/>

	<div class="flex shrink-0 items-center gap-1.5">
		<PartyMenuButton
			onClick={() => {
				onCloseEmojiSheet();
				onOpenMenu();
			}}
		/>
		<PartyGiftButton
			onClick={() => {
				onCloseEmojiSheet();
				onOpenGift();
			}}
		/>
	</div>
</footer>
