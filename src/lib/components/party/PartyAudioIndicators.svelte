<script lang="ts">
	import type { PartySeatState } from '#lib/party';
	import { Mic, MicOff, Volume2, VolumeX } from '@lucide/svelte';

	let {
		mySeat = null,
		speakerMuted = false,
		isLocalSpeaking = false,
		onToggleMic,
		onToggleSpeaker
	}: {
		mySeat?: PartySeatState | null;
		speakerMuted?: boolean;
		isLocalSpeaking?: boolean;
		onToggleMic: () => void;
		onToggleSpeaker: () => void;
	} = $props();

	let micMuted = $derived(!mySeat || mySeat.muted || mySeat.mutedByOwner);
</script>

<div class="flex shrink-0 items-center gap-1.5">
	<!-- Mic Toggle -->
	<button
		type="button"
		onclick={onToggleMic}
		aria-label="Toggle microphone"
		class="relative flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur-xl transition active:scale-90 {!mySeat
			? 'border-white/12 bg-white/[0.06] text-white/40'
			: micMuted
				? 'border-rose-400/45 bg-rose-500/20 text-rose-300'
				: isLocalSpeaking
					? 'border-fuchsia-400 bg-purple-500/30 text-white shadow-[0_0_14px_rgba(192,132,252,0.7)]'
					: 'border-emerald-400/45 bg-emerald-500/20 text-emerald-300'}"
	>
		{#if micMuted}
			<MicOff class="h-4 w-4" />
		{:else}
			<Mic class="h-4 w-4" />
		{/if}
	</button>

	<!-- Speaker Mute/Unmute (Voice only; gift sounds stay ON) -->
	<button
		type="button"
		onclick={onToggleSpeaker}
		aria-label="Toggle speaker"
		class="flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur-xl transition active:scale-90 {speakerMuted
			? 'border-rose-400/45 bg-rose-500/20 text-rose-300'
			: 'border-white/14 bg-white/[0.08] text-white/90'}"
	>
		{#if speakerMuted}
			<VolumeX class="h-4 w-4" />
		{:else}
			<Volume2 class="h-4 w-4" />
		{/if}
	</button>
</div>
