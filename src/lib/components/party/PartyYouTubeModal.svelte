<script lang="ts">
	import { extractYouTubeVideoId } from '#lib/partyYouTube';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { Loader2, Play, Square, X } from '@lucide/svelte';

	let {
		open = $bindable(false),
		isCurrentlyPlaying = false,
		isBusy = false,
		onPlayUrl,
		onStopStream
	}: {
		open?: boolean;
		isCurrentlyPlaying?: boolean;
		isBusy?: boolean;
		onPlayUrl: (rawUrl: string) => Promise<boolean>;
		onStopStream: () => Promise<boolean>;
	} = $props();

	let urlInput = $state('');
	let errorMsg = $state('');

	let parsedVideoId = $derived(extractYouTubeVideoId(urlInput));

	$effect(() => {
		if (!open) {
			urlInput = '';
			errorMsg = '';
		}
	});

	function closeModal() {
		if (isBusy) return;
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		open = false;
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (isBusy) return;

		const cleaned = urlInput.trim();
		if (!cleaned) {
			errorMsg = 'Paste a YouTube video link first.';
			return;
		}
		if (!extractYouTubeVideoId(cleaned)) {
			errorMsg = 'Invalid YouTube URL. Supports youtube.com, youtu.be & Shorts.';
			return;
		}

		errorMsg = '';
		const ok = await onPlayUrl(cleaned);
		if (ok) {
			open = false;
		}
	}

	async function handleStop() {
		if (isBusy) return;
		const ok = await onStopStream();
		if (ok) {
			open = false;
		}
	}
</script>

{#if open}
	<!-- Backdrop -->
	<button
		type="button"
		aria-label="Close Add YouTube dialog"
		disabled={isBusy}
		onclick={closeModal}
		class="fixed inset-0 z-[88] bg-black/65 backdrop-blur-xs"
	></button>

	<!-- Centered Modal Card -->
	<div
		role="dialog"
		aria-modal="true"
		aria-label="Add YouTube"
		tabindex="-1"
		class="pointer-events-none fixed inset-0 z-[89] flex items-center justify-center px-5 select-none"
	>
		<form
			onsubmit={handleSubmit}
			class="pointer-events-auto relative w-full max-w-[350px] overflow-hidden rounded-[26px] border border-purple-400/35 bg-gradient-to-b from-[#230b3d] via-[#170729] to-[#10041e] p-5 text-white shadow-[0_24px_60px_rgba(0,0,0,0.85)]"
		>
			<!-- Header: Official YouTube Icon + Add YouTube + Close -->
			<div class="flex items-center justify-between gap-2">
				<div class="flex items-center gap-2.5">
					<svg viewBox="0 0 28 20" class="h-5 w-7 shrink-0 drop-shadow" aria-hidden="true">
						<path
							d="M27.4 3.1a3.5 3.5 0 0 0-2.5-2.5C22.7 0 14 0 14 0S5.3 0 3.1.6A3.5 3.5 0 0 0 .6 3.1C0 5.3 0 10 0 10s0 4.7.6 6.9a3.5 3.5 0 0 0 2.5 2.5C5.3 20 14 20 14 20s8.7 0 10.9-.6a3.5 3.5 0 0 0 2.5-2.5C28 14.7 28 10 28 10s0-4.7-.6-6.9Z"
							fill="#FF0000"
						/>
						<path d="M11.2 14.3 18.5 10l-7.3-4.3v8.6Z" fill="#FFFFFF" />
					</svg>
					<h2 class="text-[16px] font-black tracking-tight text-white">Add YouTube</h2>
				</div>

				<button
					type="button"
					disabled={isBusy}
					onclick={closeModal}
					aria-label="Close"
					class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white/80 transition hover:bg-white/15 active:scale-90 disabled:opacity-50"
				>
					<X class="h-4 w-4" strokeWidth={2.5} />
				</button>
			</div>

			<!-- URL Input -->
			<div class="mt-4">
				<input
					type="url"
					bind:value={urlInput}
					oninput={() => {
						if (errorMsg) errorMsg = '';
					}}
					placeholder="https://youtu.be/XXXXXXXXXXX"
					autocomplete="off"
					autocapitalize="off"
					spellcheck="false"
					class="h-12 w-full rounded-2xl border border-purple-300/25 bg-white/[0.08] px-3.5 text-sm font-medium text-white placeholder-purple-200/45 outline-none transition focus:border-fuchsia-400 focus:bg-white/[0.12] select-text"
				/>

				{#if errorMsg}
					<p class="mt-2 px-1 text-[11px] font-semibold text-rose-300">{errorMsg}</p>
				{:else if parsedVideoId}
					<p class="mt-2 px-1 text-[11px] font-semibold text-emerald-300">
						Ready to stream in sync for everyone
					</p>
				{:else}
					<p class="mt-2 px-1 text-[11px] font-medium text-purple-200/55">
						Paste any YouTube video or Shorts link to watch together.
					</p>
				{/if}
			</div>

			<!-- Primary Play CTA -->
			<button
				type="submit"
				disabled={isBusy || !urlInput.trim()}
				class="mt-4 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#7c3aed] via-[#9333ea] to-[#c026d3] text-sm font-black tracking-wide text-white shadow-[0_10px_24px_rgba(147,51,234,0.45)] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-45"
			>
				{#if isBusy}
					<Loader2 class="h-4 w-4 animate-spin" />
					<span>Starting...</span>
				{:else}
					<Play class="h-4 w-4 fill-current" />
					<span>Play</span>
				{/if}
			</button>

			{#if isCurrentlyPlaying}
				<button
					type="button"
					disabled={isBusy}
					onclick={handleStop}
					class="mt-2.5 flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-rose-400/35 bg-rose-500/15 text-xs font-extrabold text-rose-300 transition hover:bg-rose-500/25 active:scale-[0.98] disabled:opacity-50"
				>
					<Square class="h-3.5 w-3.5 fill-current" />
					<span>Stop Current Stream</span>
				</button>
			{/if}
		</form>
	</div>
{/if}
