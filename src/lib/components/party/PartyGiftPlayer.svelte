<script lang="ts">
	import { resolveCachedGiftMediaUrl, type PartyGiftEvent } from '#lib/partyGifts';
	import { Gift, UserRound } from '@lucide/svelte';

	interface SvgaPlayerInstance {
		loops: number;
		clearsAfterStop: boolean;
		setContentMode?: (mode: string) => void;
		setVideoItem: (item: unknown) => void;
		startAnimation: () => void;
		stopAnimation: () => void;
		clear?: () => void;
		onFinished: (cb: () => void) => void;
	}

	interface SvgaParserInstance {
		load: (
			url: string,
			success: (videoItem: unknown) => void,
			failure?: (err: unknown) => void
		) => void;
	}

	interface SvgaModuleLike {
		Player: new (el: HTMLElement) => SvgaPlayerInstance;
		Parser: new () => SvgaParserInstance;
	}

	const TRANSPARENT_POSTER =
		'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

	let {
		event = null,
		onFinished
	}: {
		event?: PartyGiftEvent | null;
		onFinished: (eventId: string) => void;
	} = $props();

	let svgaHostEl = $state<HTMLDivElement | null>(null);
	let videoEl = $state<HTMLVideoElement | null>(null);
	let mp4Visible = $state(false);
	let svgaVisible = $state(false);

	let recipientLabel = $derived.by(() => {
		if (!event) return '';
		const names = event.recipientNames;
		if (names.length === 0) return '';
		if (names.length === 1) return names[0];
		if (names.length === 2) return `${names[0]} & ${names[1]}`;
		return `${names[0]} +${names.length - 1}`;
	});

	$effect(() => {
		const active = event;
		if (!active) {
			mp4Visible = false;
			svgaVisible = false;
			return;
		}

		let finished = false;
		let cancelled = false;
		let audioEl: HTMLAudioElement | null = null;
		let svgaPlayer: SvgaPlayerInstance | null = null;
		const revokers: Array<() => void> = [];

		mp4Visible = false;
		svgaVisible = false;

		const completeOnce = () => {
			if (finished || cancelled) return;
			finished = true;
			onFinished(active.eventId);
		};

		// Hard safety ceiling so a stalled network file can never freeze the room queue
		const safetyTimer = setTimeout(completeOnce, 18_000);

		const stopAudio = () => {
			if (!audioEl) return;
			try {
				audioEl.pause();
				audioEl.src = '';
			} catch {
				// Ignore
			}
			audioEl = null;
		};

		if (active.format === 'mp4') {
			const el = videoEl;
			if (!el) {
				clearTimeout(safetyTimer);
				return;
			}

			el.setAttribute('webkit-playsinline', 'true');

			const onPlaying = () => {
				if (cancelled) return;
				mp4Visible = true;
			};
			const onEnded = () => {
				mp4Visible = false;
				completeOnce();
			};
			const onError = () => {
				mp4Visible = false;
				completeOnce();
			};

			el.addEventListener('playing', onPlaying);
			el.addEventListener('ended', onEnded);
			el.addEventListener('error', onError);

			void (async () => {
				const resolved = await resolveCachedGiftMediaUrl(active.mediaUrl);
				revokers.push(resolved.revoke);
				if (cancelled || !el) return;

				el.pause();
				el.currentTime = 0;
				el.muted = false;
				el.volume = 1;
				el.src = resolved.url;
				el.load();

				try {
					await el.play();
				} catch {
					// Browser autoplay policy fallback (Web only; Android WebView unlocks audio in MainActivity)
					if (cancelled) return;
					try {
						el.muted = true;
						await el.play();
					} catch {
						completeOnce();
					}
				}
			})();

			return () => {
				cancelled = true;
				clearTimeout(safetyTimer);
				el.removeEventListener('playing', onPlaying);
				el.removeEventListener('ended', onEnded);
				el.removeEventListener('error', onError);
				try {
					el.pause();
					el.removeAttribute('src');
					el.load();
				} catch {
					// Ignore
				}
				mp4Visible = false;
				for (const fn of revokers) fn();
			};
		}

		// SVGA + optional separate MP3 audio
		const host = svgaHostEl;
		if (!host) {
			clearTimeout(safetyTimer);
			return;
		}

		void (async () => {
			try {
				const [svgaImport, resolvedMedia, resolvedSound] = await Promise.all([
					import('svgaplayerweb'),
					resolveCachedGiftMediaUrl(active.mediaUrl),
					active.soundUrl
						? resolveCachedGiftMediaUrl(active.soundUrl)
						: Promise.resolve({ url: '', revoke: () => {} })
				]);

				revokers.push(resolvedMedia.revoke, resolvedSound.revoke);
				if (cancelled || !host) return;

				const mod = ((svgaImport as { default?: unknown }).default ?? svgaImport) as SvgaModuleLike;
				host.innerHTML = '';

				const player = new mod.Player(host);
				svgaPlayer = player;
				player.loops = 1;
				player.clearsAfterStop = true;
				if (typeof player.setContentMode === 'function') {
					player.setContentMode(active.fit === 'cover' ? 'AspectFill' : 'AspectFit');
				}

				const parser = new mod.Parser();

				const startWithItem = (videoItem: unknown) => {
					if (cancelled) return;
					player.setVideoItem(videoItem);
					player.onFinished(() => {
						stopAudio();
						svgaVisible = false;
						completeOnce();
					});

					if (resolvedSound.url) {
						audioEl = new Audio(resolvedSound.url);
						audioEl.volume = 1;
						void audioEl.play().catch(() => {});
					}

					svgaVisible = true;
					player.startAnimation();
				};

				parser.load(
					resolvedMedia.url,
					startWithItem,
					() => {
						// Direct CDN fallback if Blob URL fails in any WebView build
						if (cancelled || resolvedMedia.url === active.mediaUrl) {
							completeOnce();
							return;
						}
						parser.load(active.mediaUrl, startWithItem, () => completeOnce());
					}
				);
			} catch {
				completeOnce();
			}
		})();

		return () => {
			cancelled = true;
			clearTimeout(safetyTimer);
			stopAudio();
			if (svgaPlayer) {
				try {
					svgaPlayer.stopAnimation();
					svgaPlayer.clear?.();
				} catch {
					// Ignore
				}
				svgaPlayer = null;
			}
			host.innerHTML = '';
			svgaVisible = false;
			for (const fn of revokers) fn();
		};
	});
</script>

{#if event}
	<div
		class="pointer-events-none fixed inset-0 z-[65] flex items-center justify-center overflow-hidden select-none"
	>
		<div class="relative h-dvh w-full max-w-[480px] overflow-hidden">
			<!-- Floating Compact Gift Banner -->
			<div
				class="gift-banner-in absolute top-[calc(4.6rem+env(safe-area-inset-top))] left-3 z-20 flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-full border border-fuchsia-300/40 bg-gradient-to-r from-[#2c093f]/90 via-[#5a125f]/85 to-[#ff2e93]/75 py-1 pr-3 pl-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.5)] backdrop-blur-md"
			>
				<div class="h-8 w-8 shrink-0 overflow-hidden rounded-full border border-amber-300/80 bg-[#230633]">
					{#if event.senderAvatarUrl}
						<img
							src={event.senderAvatarUrl}
							alt=""
							draggable="false"
							class="h-full w-full object-cover"
						/>
					{:else}
						<div class="flex h-full w-full items-center justify-center">
							<UserRound class="h-4 w-4 text-purple-200" />
						</div>
					{/if}
				</div>

				<div class="min-w-0 leading-tight">
					<p class="truncate text-[11px] font-extrabold text-white">
						{event.senderName}
					</p>
					<p class="truncate text-[10px] font-semibold text-amber-200">
						Sent {event.giftName}{recipientLabel ? ` to ${recipientLabel}` : ''}
					</p>
				</div>

				{#if event.thumbUrl}
					<img
						src={event.thumbUrl}
						alt=""
						draggable="false"
						class="h-7 w-7 shrink-0 object-contain"
					/>
				{:else}
					<Gift class="h-4 w-4 shrink-0 text-amber-300" />
				{/if}
			</div>

			<!-- Full-Screen Portrait Gift Layer (Zero Controls / Zero Play Icon) -->
			{#if event.format === 'mp4'}
				<!-- svelte-ignore a11y_media_has_caption -->
				<video
					bind:this={videoEl}
					poster={TRANSPARENT_POSTER}
					playsinline
					preload="auto"
					disablepictureinpicture
					disableremoteplayback
					class="gift-mp4-video pointer-events-none h-full w-full transition-opacity duration-300 {event.fit ===
					'cover'
						? 'object-cover'
						: 'object-contain'}"
					style:opacity={mp4Visible ? event.opacity : 0}
					style:mix-blend-mode={event.blendMode}
				></video>
			{:else}
				<div
					bind:this={svgaHostEl}
					class="pointer-events-none h-full w-full transition-opacity duration-200"
					style:opacity={svgaVisible ? event.opacity : 0}
					style:mix-blend-mode={event.blendMode}
				></div>
			{/if}
		</div>
	</div>
{/if}

<style>
	.gift-banner-in {
		animation: gift-slide-in 0.3s cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	@keyframes gift-slide-in {
		0% {
			opacity: 0;
			transform: translateX(-24px);
		}
		100% {
			opacity: 1;
			transform: translateX(0);
		}
	}

	.gift-mp4-video::-webkit-media-controls,
	.gift-mp4-video::-webkit-media-controls-enclosure,
	.gift-mp4-video::-webkit-media-controls-panel,
	.gift-mp4-video::-webkit-media-controls-play-button,
	.gift-mp4-video::-webkit-media-controls-start-playback-button {
		display: none !important;
		-webkit-appearance: none !important;
		opacity: 0 !important;
	}
</style>
