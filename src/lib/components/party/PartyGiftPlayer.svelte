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

	interface FlyingThumbItem {
		id: string;
		fromX: number;
		fromY: number;
		midX: number;
		midY: number;
		dx: number;
		dy: number;
		toX: number;
		toY: number;
		delayMs: number;
	}

	const TRANSPARENT_POSTER =
		'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
	const FLIGHT_DURATION_MS = 780;
	const FLIGHT_STAGGER_MS = 65;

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
	let flyingThumbs = $state<FlyingThumbItem[]>([]);

	let recipientLabel = $derived.by(() => {
		if (!event) return '';
		const names = event.recipientNames;
		if (names.length === 0) return '';
		if (names.length === 1) return names[0];
		if (names.length === 2) return `${names[0]} & ${names[1]}`;
		return `${names[0]} +${names.length - 1}`;
	});

	function findSeatCenterByUid(uid: string): { x: number; y: number } | null {
		if (!uid || typeof document === 'undefined') return null;
		const nodes = document.querySelectorAll<HTMLElement>('[data-party-seat-uid]');
		for (const el of nodes) {
			if (el.getAttribute('data-party-seat-uid') === uid) {
				const rect = el.getBoundingClientRect();
				if (rect.width > 0 && rect.height > 0) {
					return {
						x: rect.left + rect.width / 2,
						y: rect.top + rect.height / 2
					};
				}
			}
		}
		return null;
	}

	function buildFlyingThumbs(active: PartyGiftEvent): { items: FlyingThumbItem[]; totalMs: number } {
		if (typeof window === 'undefined' || !active.recipientUids || active.recipientUids.length === 0) {
			return { items: [], totalMs: 0 };
		}

		// Sender origin: sender's seat center, or bottom-center if sender is in audience
		const senderCenter = findSeatCenterByUid(active.senderUid) ?? {
			x: window.innerWidth / 2,
			y: Math.max(120, window.innerHeight - 96)
		};

		const items: FlyingThumbItem[] = [];
		for (let i = 0; i < active.recipientUids.length; i++) {
			const recUid = active.recipientUids[i];
			const targetCenter = findSeatCenterByUid(recUid);
			if (!targetCenter) continue;

			const dx = targetCenter.x - senderCenter.x;
			const dy = targetCenter.y - senderCenter.y;
			const distance = Math.hypot(dx, dy);
			const arcLift = Math.min(72, Math.max(34, distance * 0.24));

			items.push({
				id: `${active.eventId}_${recUid}_${i}`,
				fromX: senderCenter.x,
				fromY: senderCenter.y,
				midX: dx * 0.5,
				midY: dy * 0.5 - arcLift,
				dx,
				dy,
				toX: targetCenter.x,
				toY: targetCenter.y,
				delayMs: i * FLIGHT_STAGGER_MS
			});
		}

		if (items.length === 0) {
			return { items: [], totalMs: 0 };
		}

		const totalMs = FLIGHT_DURATION_MS + (items.length - 1) * FLIGHT_STAGGER_MS;
		return { items, totalMs };
	}

	$effect(() => {
		const active = event;
		if (!active) {
			mp4Visible = false;
			svgaVisible = false;
			flyingThumbs = [];
			return;
		}

		let finished = false;
		let cancelled = false;
		let audioEl: HTMLAudioElement | null = null;
		let svgaPlayer: SvgaPlayerInstance | null = null;
		let flightTimer: ReturnType<typeof setTimeout> | null = null;
		const revokers: Array<() => void> = [];

		mp4Visible = false;
		svgaVisible = false;

		const completeOnce = () => {
			if (finished || cancelled) return;
			finished = true;
			flyingThumbs = [];
			onFinished(active.eventId);
		};

		// Hard safety ceiling so a stalled network file can never freeze the room queue
		const safetyTimer = setTimeout(completeOnce, 20_000);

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

		// Phase 1: Fly gift thumbnail from sender seat -> receiver seat(s) while preloading media in parallel
		const { items: flights, totalMs: flightTotalMs } = buildFlyingThumbs(active);
		flyingThumbs = flights;

		const flightDonePromise =
			flightTotalMs > 0
				? new Promise<void>((resolve) => {
						flightTimer = setTimeout(() => {
							flightTimer = null;
							if (!cancelled) {
								flyingThumbs = [];
							}
							resolve();
						}, flightTotalMs);
					})
				: Promise.resolve();

		if (active.format === 'mp4') {
			const el = videoEl;
			if (!el) {
				clearTimeout(safetyTimer);
				if (flightTimer) clearTimeout(flightTimer);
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
				// Preload MP4 blob while thumbnail is flying
				const [resolved] = await Promise.all([
					resolveCachedGiftMediaUrl(active.mediaUrl),
					flightDonePromise
				]);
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
				if (flightTimer) clearTimeout(flightTimer);
				flyingThumbs = [];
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
			if (flightTimer) clearTimeout(flightTimer);
			return;
		}

		void (async () => {
			try {
				// Preload svgaplayerweb + SVGA binary + MP3 while thumbnail flies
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
				const parser = new mod.Parser();

				const loadVideoItem = (url: string) =>
					new Promise<unknown>((resolve, reject) => {
						parser.load(url, resolve, reject);
					});

				let videoItem: unknown;
				try {
					videoItem = await loadVideoItem(resolvedMedia.url);
				} catch {
					if (cancelled || resolvedMedia.url === active.mediaUrl) {
						completeOnce();
						return;
					}
					videoItem = await loadVideoItem(active.mediaUrl);
				}

				// Wait for thumbnail flight to land before starting full-screen SVGA + sound
				await flightDonePromise;
				if (cancelled || !host) return;

				host.innerHTML = '';
				const player = new mod.Player(host);
				svgaPlayer = player;
				player.loops = 1;
				player.clearsAfterStop = true;
				if (typeof player.setContentMode === 'function') {
					player.setContentMode(active.fit === 'cover' ? 'AspectFill' : 'AspectFit');
				}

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
			} catch {
				completeOnce();
			}
		})();

		return () => {
			cancelled = true;
			clearTimeout(safetyTimer);
			if (flightTimer) clearTimeout(flightTimer);
			flyingThumbs = [];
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
	<!-- Phase 1: Flying Thumbnail from Sender Seat -> Receiver Seat(s) -->
	{#if flyingThumbs.length > 0}
		<div class="pointer-events-none fixed inset-0 z-[72] overflow-hidden select-none">
			{#each flyingThumbs as item (item.id)}
				<!-- Flying Thumbnail with Arc Trajectory -->
				<div
					class="gift-fly-thumb fixed"
					style="left: {item.fromX}px; top: {item.fromY}px; --mid-x: {item.midX}px; --mid-y: {item.midY}px; --dx: {item.dx}px; --dy: {item.dy}px; animation-delay: {item.delayMs}ms;"
				>
					<div
						class="flex h-14 w-14 items-center justify-center rounded-full bg-fuchsia-500/20 p-1.5 shadow-[0_0_24px_rgba(255,46,147,0.85)] ring-2 ring-amber-300/80 backdrop-blur-[2px]"
					>
						{#if event.thumbUrl}
							<img
								src={event.thumbUrl}
								alt=""
								draggable="false"
								class="h-full w-full object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)]"
							/>
						{:else}
							<Gift class="h-7 w-7 text-amber-300" />
						{/if}
					</div>
				</div>

				<!-- Receiver Seat Arrival Glow Burst -->
				<div
					class="gift-land-ring fixed rounded-full border-2 border-amber-300/90 shadow-[0_0_22px_rgba(255,46,147,0.9)]"
					style="left: {item.toX}px; top: {item.toY}px; animation-delay: {item.delayMs + 590}ms;"
				></div>
			{/each}
		</div>
	{/if}

	<!-- Phase 2: Floating Gift Banner + Full-Screen SVGA / Zero-Icon MP4 Layer -->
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
	.gift-fly-thumb {
		will-change: transform, opacity;
		animation: gift-fly-arc 780ms cubic-bezier(0.22, 0.9, 0.32, 1) both;
	}

	@keyframes gift-fly-arc {
		0% {
			opacity: 0;
			transform: translate3d(-50%, -50%, 0) scale(0.42);
		}
		15% {
			opacity: 1;
			transform: translate3d(-50%, -50%, 0) scale(1.1);
		}
		55% {
			opacity: 1;
			transform: translate3d(calc(-50% + var(--mid-x)), calc(-50% + var(--mid-y)), 0) scale(1.24);
		}
		88% {
			opacity: 1;
			transform: translate3d(calc(-50% + var(--dx)), calc(-50% + var(--dy)), 0) scale(0.92);
		}
		100% {
			opacity: 0;
			transform: translate3d(calc(-50% + var(--dx)), calc(-50% + var(--dy)), 0) scale(1.32);
		}
	}

	.gift-land-ring {
		width: 68px;
		height: 68px;
		opacity: 0;
		will-change: transform, opacity;
		animation: gift-land-burst 300ms ease-out both;
	}

	@keyframes gift-land-burst {
		0% {
			opacity: 0.95;
			transform: translate3d(-50%, -50%, 0) scale(0.55);
		}
		100% {
			opacity: 0;
			transform: translate3d(-50%, -50%, 0) scale(1.45);
		}
	}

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
