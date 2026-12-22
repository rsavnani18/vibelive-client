<script lang="ts">
	import { resolveCachedGiftMediaUrl, type PartyGiftEvent } from '#lib/partyGifts';
	import { Gift, UserRound } from '@lucide/svelte';

	interface SvgaVideoEntityLike {
		FPS?: number;
		frames?: number;
	}

	interface SvgaPlayerInstance {
		loops: number;
		clearsAfterStop: boolean;
		setContentMode?: (mode: string) => void;
		setVideoItem: (item: unknown) => void;
		startAnimation: () => void;
		stepToFrame?: (frame: number, andPlay: boolean) => void;
		stepToPercentage?: (percentage: number, andPlay: boolean) => void;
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
		getServerNowMs = () => Date.now(),
		onFinished
	}: {
		event?: PartyGiftEvent | null;
		getServerNowMs?: () => number;
		onFinished: (eventId: string) => void;
	} = $props();

	let svgaHostEl = $state<HTMLDivElement | null>(null);
	let videoEl = $state<HTMLVideoElement | null>(null);
	let mp4Visible = $state(false);
	let svgaVisible = $state(false);
	let bannerVisible = $state(false);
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
		// Track format DOM nodes so switching MP4 <-> SVGA on interrupt binds immediately
		const activeVideoEl = active?.format === 'mp4' ? videoEl : null;
		const activeSvgaHostEl = active && active.format !== 'mp4' ? svgaHostEl : null;

		if (!active) {
			mp4Visible = false;
			svgaVisible = false;
			bannerVisible = false;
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
			bannerVisible = false;
			mp4Visible = false;
			svgaVisible = false;
			onFinished(active.eventId);
		};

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

		const canonicalFlightMs =
			FLIGHT_DURATION_MS + Math.min(400, Math.max(0, active.recipientCount - 1) * FLIGHT_STAGGER_MS);
		const initialElapsedMs =
			active.createdAt > 0 ? Math.max(0, getServerNowMs() - active.createdAt) : 0;
		const isLateJoin = initialElapsedMs >= canonicalFlightMs - 150;

		// Hard safety ceiling adjusted by already-elapsed time
		const safetyMs = Math.max(3_000, 24_000 - initialElapsedMs);
		const safetyTimer = setTimeout(completeOnce, safetyMs);

		// Phase 1: Live users see flying thumbnail + banner immediately; mid-animation joiners skip straight to synced media
		let flightDonePromise: Promise<void>;
		if (isLateJoin) {
			bannerVisible = false;
			flyingThumbs = [];
			flightDonePromise = Promise.resolve();
		} else {
			bannerVisible = true;
			const { items: flights, totalMs: flightTotalMs } = buildFlyingThumbs(active);
			const remainingFlightMs =
				flightTotalMs > 0 ? Math.max(200, flightTotalMs - initialElapsedMs) : 0;
			flyingThumbs = remainingFlightMs > 0 ? flights : [];

			flightDonePromise =
				remainingFlightMs > 0
					? new Promise<void>((resolve) => {
							flightTimer = setTimeout(() => {
								flightTimer = null;
								if (!cancelled) {
									flyingThumbs = [];
								}
								resolve();
							}, remainingFlightMs);
						})
					: Promise.resolve();
		}

		// --- MP4 FORMAT (Exact timestamp seek for mid-animation joiners) ---
		if (active.format === 'mp4') {
			const el = activeVideoEl;
			if (!el) {
				clearTimeout(safetyTimer);
				if (flightTimer) clearTimeout(flightTimer);
				return;
			}

			el.setAttribute('webkit-playsinline', 'true');

			const onPlaying = () => {
				if (cancelled) return;
				bannerVisible = true;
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
				const [resolved] = await Promise.all([
					resolveCachedGiftMediaUrl(active.mediaUrl),
					flightDonePromise
				]);
				revokers.push(resolved.revoke);
				if (cancelled || !el) return;

				el.pause();
				el.muted = false;
				el.volume = 1;
				el.src = resolved.url;

				// Wait for video metadata so we know exact duration & can seek cleanly
				await new Promise<void>((resolve) => {
					if (el.readyState >= 1) {
						resolve();
						return;
					}
					let settled = false;
					const done = () => {
						if (settled) return;
						settled = true;
						el.removeEventListener('loadedmetadata', done);
						el.removeEventListener('error', done);
						resolve();
					};
					el.addEventListener('loadedmetadata', done, { once: true });
					el.addEventListener('error', done, { once: true });
					setTimeout(done, 4500);
					el.load();
				});

				if (cancelled || !el) return;

				const liveMediaMs =
					active.createdAt > 0
						? Math.max(0, getServerNowMs() - active.createdAt - canonicalFlightMs)
						: 0;
				const targetSec = liveMediaMs / 1000;
				const durationSec = el.duration;

				// If animation already ended before this user finished loading, exit silently with zero flash
				if (Number.isFinite(durationSec) && durationSec > 0 && targetSec >= durationSec - 0.18) {
					completeOnce();
					return;
				}

				if (targetSec > 0.25) {
					try {
						el.currentTime =
							Number.isFinite(durationSec) && durationSec > 0
								? Math.min(targetSec, Math.max(0, durationSec - 0.25))
								: targetSec;
					} catch {
						// Fallback to start if browser rejects seek
					}
				} else {
					el.currentTime = 0;
				}

				bannerVisible = true;

				try {
					await el.play();
				} catch {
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
				bannerVisible = false;
				for (const fn of revokers) fn();
			};
		}

		// --- SVGA + OPTIONAL MP3 AUDIO (Exact frame + audio seek for mid-animation joiners) ---
		const host = activeSvgaHostEl;
		if (!host) {
			clearTimeout(safetyTimer);
			if (flightTimer) clearTimeout(flightTimer);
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

				await flightDonePromise;
				if (cancelled || !host) return;

				const vi = videoItem as SvgaVideoEntityLike | null;
				const totalFrames = Number(vi?.frames ?? 0);
				const fps = Number(vi?.FPS ?? 20) || 20;
				const totalDurationMs = totalFrames > 0 ? (totalFrames / fps) * 1000 : 0;

				const liveMediaMs =
					active.createdAt > 0
						? Math.max(0, getServerNowMs() - active.createdAt - canonicalFlightMs)
						: 0;

				// If SVGA already finished before user joined/loaded, exit cleanly without flashing banner
				if (totalDurationMs > 0 && liveMediaMs >= totalDurationMs - 120) {
					completeOnce();
					return;
				}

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

				const targetSec = liveMediaMs / 1000;
				if (resolvedSound.url) {
					const sound = new Audio(resolvedSound.url);
					sound.volume = 1;
					audioEl = sound;

					const startAudioSynced = () => {
						if (cancelled || audioEl !== sound) return;
						if (targetSec > 0.25) {
							try {
								if (!Number.isFinite(sound.duration) || targetSec < sound.duration - 0.15) {
									sound.currentTime = targetSec;
								} else {
									return;
								}
							} catch {
								// Play from start if browser blocks early seek
							}
						}
						void sound.play().catch(() => {});
					};

					if (targetSec > 0.25) {
						sound.addEventListener('loadedmetadata', startAudioSynced, { once: true });
						sound.load();
					} else {
						startAudioSynced();
					}
				}

				bannerVisible = true;
				svgaVisible = true;

				if (liveMediaMs > 250 && totalFrames > 1) {
					const startFrame = Math.min(
						totalFrames - 1,
						Math.max(0, Math.floor((liveMediaMs / 1000) * fps))
					);
					if (typeof player.stepToFrame === 'function') {
						player.stepToFrame(startFrame, true);
					} else if (typeof player.stepToPercentage === 'function') {
						player.stepToPercentage(Math.min(0.99, startFrame / totalFrames), true);
					} else {
						player.startAnimation();
					}
				} else {
					player.startAnimation();
				}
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
			bannerVisible = false;
			for (const fn of revokers) fn();
		};
	});
</script>

{#if event}
	{#key event.eventId}
		<!-- Phase 1: Flying Thumbnail from Sender Seat -> Receiver Seat(s) -->
		{#if flyingThumbs.length > 0}
			<div class="pointer-events-none fixed inset-0 z-[72] overflow-hidden select-none">
				{#each flyingThumbs as item (item.id)}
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
				{#if bannerVisible}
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
				{/if}

				{#if event.format === 'mp4'}
					<!-- svelte-ignore a11y_media_has_caption -->
					<video
						bind:this={videoEl}
						poster={TRANSPARENT_POSTER}
						playsinline
						preload="auto"
						disablepictureinpicture
						disableremoteplayback
						class="gift-mp4-video pointer-events-none h-full w-full transition-opacity duration-200 {event.fit ===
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
	{/key}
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
