<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { PartyChatMessage, PartyPresenceState } from '#lib/party';
	import {
		computeLiveYouTubePosition,
		formatVideoTime,
		loadYouTubeIframeAPI,
		type PartyYouTubeState,
		type YTPlayerInstance
	} from '#lib/partyYouTube';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import {
		AlertCircle,
		Gift,
		Link2,
		Loader2,
		Maximize,
		Minimize,
		Pause,
		Play,
		UserRound,
		Volume2,
		VolumeX,
		X
	} from '@lucide/svelte';

	let {
		ytState,
		isOwner = false,
		isBusy = false,
		chatMessages = [],
		membersMap = {},
		getServerNowMs,
		onOwnerTogglePlay,
		onOwnerSeek,
		onOwnerChangeVideo,
		onOwnerStop
	}: {
		ytState: PartyYouTubeState;
		isOwner?: boolean;
		isBusy?: boolean;
		chatMessages?: PartyChatMessage[];
		membersMap?: Record<string, PartyPresenceState>;
		getServerNowMs: () => number;
		onOwnerTogglePlay: (nextStatus: 'playing' | 'paused', currentSec: number) => void;
		onOwnerSeek: (targetSec: number) => void;
		onOwnerChangeVideo: () => void;
		onOwnerStop: () => void;
	} = $props();

	let mountHostEl = $state<HTMLDivElement | null>(null);
	let player: YTPlayerInstance | null = null;
	let playerReady = $state(false);
	let playerLoading = $state(true);
	let playerError = $state('');

	let currentSec = $state(0);
	let durationSec = $state(0);
	let isLocalMuted = $state(false);
	let needsUnmuteTap = $state(false);
	let isFullscreen = $state(false);
	let isScrubbing = $state(false);
	let scrubPreviewSec = $state(0);
	let controlsVisible = $state(true);

	let loadedVideoId = '';
	let lastSyncKey = '';
	let hideControlsTimer: ReturnType<typeof setTimeout> | null = null;
	let autoplayGuardTimer: ReturnType<typeof setTimeout> | null = null;
	let destroyed = false;

	// Show latest 3 live chat/gift/game bubbles floating on lower-left of video
	let overlayChats = $derived.by(() => {
		const filtered = chatMessages.filter((m) => m.type !== 'admin');
		return filtered.slice(-3);
	});

	let displayedSec = $derived(isScrubbing ? scrubPreviewSec : currentSec);
	let progressPct = $derived(
		durationSec > 0 ? Math.min(100, Math.max(0, (displayedSec / durationSec) * 100)) : 0
	);

	function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function bumpControlsVisibility() {
		controlsVisible = true;
		if (hideControlsTimer) clearTimeout(hideControlsTimer);
		hideControlsTimer = setTimeout(() => {
			if (ytState.status === 'playing' && !isScrubbing) {
				controlsVisible = false;
			}
		}, 3800);
	}

	function readSafeCurrentTime(): number {
		if (!player || !playerReady) {
			return computeLiveYouTubePosition(ytState, getServerNowMs(), durationSec);
		}
		try {
			const t = player.getCurrentTime();
			if (Number.isFinite(t) && t >= 0) return t;
		} catch {
			// Ignore player read error
		}
		return computeLiveYouTubePosition(ytState, getServerNowMs(), durationSec);
	}

	function readSafeDuration(): number {
		if (!player || !playerReady) return durationSec;
		try {
			const d = player.getDuration();
			if (Number.isFinite(d) && d > 0) return d;
		} catch {
			// Ignore
		}
		return durationSec;
	}

	function scheduleAutoplayCheck() {
		if (autoplayGuardTimer) clearTimeout(autoplayGuardTimer);
		autoplayGuardTimer = setTimeout(() => {
			if (destroyed || !player || !playerReady || ytState.status !== 'playing') return;
			try {
				const st = player.getPlayerState();
				// If browser/WebView blocked unmuted autoplay (-1 unstarted / 2 paused / 5 cued), retry muted
				if (st === -1 || st === 2 || st === 5) {
					player.mute();
					isLocalMuted = true;
					needsUnmuteTap = true;
					player.playVideo();
				}
			} catch {
				// Ignore
			}
		}, 1200);
	}

	function syncPlayerToState(state: PartyYouTubeState, forceSeek = false) {
		if (!player || !playerReady || destroyed) return;

		const dur = readSafeDuration();
		if (dur > 0) durationSec = dur;
		const targetSec = computeLiveYouTubePosition(state, getServerNowMs(), dur);

		try {
			if (loadedVideoId !== state.videoId) {
				loadedVideoId = state.videoId;
				playerError = '';
				playerLoading = true;
				currentSec = targetSec;
				if (state.status === 'playing') {
					player.loadVideoById({ videoId: state.videoId, startSeconds: Math.floor(targetSec) });
					scheduleAutoplayCheck();
				} else {
					player.cueVideoById({ videoId: state.videoId, startSeconds: Math.floor(targetSec) });
				}
				return;
			}

			const actual = readSafeCurrentTime();
			const drift = Math.abs(actual - targetSec);
			const pState = player.getPlayerState();

			if (state.status === 'playing') {
				if (forceSeek || drift > 1.8) {
					player.seekTo(targetSec, true);
					currentSec = targetSec;
				}
				if (pState !== 1 && pState !== 3) {
					player.playVideo();
					scheduleAutoplayCheck();
				}
			} else {
				if (pState === 1 || pState === 3) {
					player.pauseVideo();
				}
				if (forceSeek || drift > 0.8) {
					player.seekTo(targetSec, true);
					currentSec = targetSec;
				}
			}
		} catch {
			// Ignore transient YouTube IFrame errors
		}
	}

	function handleToggleMute() {
		tapHaptic(ImpactStyle.Light);
		bumpControlsVisibility();
		if (!player || !playerReady) return;
		try {
			if (isLocalMuted) {
				player.unMute();
				player.setVolume(100);
				isLocalMuted = false;
				needsUnmuteTap = false;
				if (ytState.status === 'playing') {
					player.playVideo();
				}
			} else {
				player.mute();
				isLocalMuted = true;
				needsUnmuteTap = false;
			}
		} catch {
			// Ignore
		}
	}

	function handleTogglePlayPause() {
		if (!isOwner || isBusy) return;
		tapHaptic(ImpactStyle.Light);
		bumpControlsVisibility();
		const nowSec = readSafeCurrentTime();
		const nextStatus = ytState.status === 'playing' ? 'paused' : 'playing';
		onOwnerTogglePlay(nextStatus, nowSec);
	}

	function handleScrubInput(e: Event) {
		if (!isOwner || durationSec <= 0) return;
		const input = e.currentTarget as HTMLInputElement;
		isScrubbing = true;
		scrubPreviewSec = Number(input.value) || 0;
		bumpControlsVisibility();
	}

	function handleScrubCommit(e: Event) {
		if (!isOwner || durationSec <= 0) return;
		const input = e.currentTarget as HTMLInputElement;
		const target = Math.max(0, Math.min(durationSec, Number(input.value) || 0));
		isScrubbing = false;
		currentSec = target;
		tapHaptic(ImpactStyle.Light);
		onOwnerSeek(target);
		bumpControlsVisibility();
	}

	function handleToggleFullscreen() {
		tapHaptic(ImpactStyle.Light);
		isFullscreen = !isFullscreen;
		bumpControlsVisibility();
	}

	export function exitFullscreenIfOpen(): boolean {
		if (!isFullscreen) return false;
		isFullscreen = false;
		return true;
	}

	onMount(() => {
		destroyed = false;
		const initial = untrack(() => ytState);

		void (async () => {
			try {
				const YT = await loadYouTubeIframeAPI();
				if (destroyed || !mountHostEl) return;

				const startAt = Math.floor(computeLiveYouTubePosition(initial, getServerNowMs()));
				loadedVideoId = initial.videoId;

				const playerVars: Record<string, string | number> = {
					autoplay: initial.status === 'playing' ? 1 : 0,
					controls: 0,
					disablekb: 1,
					fs: 0,
					iv_load_policy: 3,
					modestbranding: 1,
					playsinline: 1,
					rel: 0,
					enablejsapi: 1,
					start: startAt
				};

				if (
					typeof window !== 'undefined' &&
					(window.location.protocol === 'https:' || window.location.protocol === 'http:')
				) {
					playerVars.origin = window.location.origin;
				}

				const hostDiv = document.createElement('div');
				hostDiv.style.width = '100%';
				hostDiv.style.height = '100%';
				mountHostEl.innerHTML = '';
				mountHostEl.appendChild(hostDiv);

				player = new YT.Player(hostDiv, {
					width: '100%',
					height: '100%',
					videoId: initial.videoId,
					playerVars,
					events: {
						onReady: (ev) => {
							if (destroyed) return;
							player = ev.target;
							playerReady = true;
							playerLoading = false;
							try {
								const iframe = ev.target.getIframe();
								iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
								iframe.style.width = '100%';
								iframe.style.height = '100%';
								iframe.style.border = '0';
							} catch {
								// Ignore
							}
							const latest = untrack(() => ytState);
							lastSyncKey = `${latest.videoId}|${latest.status}|${latest.positionSec}|${latest.updatedAt}`;
							syncPlayerToState(latest, true);
							bumpControlsVisibility();
						},
						onStateChange: (ev) => {
							if (destroyed) return;
							const st = ev.data;
							if (st === 1) {
								playerLoading = false;
								playerError = '';
								const d = readSafeDuration();
								if (d > 0) durationSec = d;
							} else if (st === 3) {
								playerLoading = true;
							} else if (st === 2 || st === 5) {
								playerLoading = false;
							} else if (st === 0) {
								playerLoading = false;
								const d = readSafeDuration();
								if (d > 0) currentSec = d;
							}
						},
						onError: (ev) => {
							if (destroyed) return;
							playerLoading = false;
							if (ev.data === 101 || ev.data === 150) {
								playerError = 'This video cannot be embedded. Try another YouTube link.';
							} else if (ev.data === 100) {
								playerError = 'Video not found or private.';
							} else {
								playerError = 'Unable to play this YouTube video.';
							}
						}
					}
				});
			} catch {
				if (!destroyed) {
					playerLoading = false;
					playerError = 'Failed to load YouTube player.';
				}
			}
		})();

		// Smooth UI clock (500ms) + gentle drift correction (every 2.5s)
		let tickCount = 0;
		const timer = setInterval(() => {
			if (destroyed || !playerReady || !player) return;
			tickCount += 1;

			const d = readSafeDuration();
			if (d > 0) durationSec = d;

			const st = untrack(() => ytState);
			if (!isScrubbing) {
				currentSec = readSafeCurrentTime();
			}

			// Every ~2.5s keep late joiners / network hiccups aligned within ~2.2s
			if (tickCount % 5 === 0 && !isScrubbing) {
				const target = computeLiveYouTubePosition(st, getServerNowMs(), d);
				try {
					const pState = player.getPlayerState();
					if (st.status === 'playing' && pState === 1) {
						if (Math.abs(currentSec - target) > 2.2 && (d <= 0 || target < d - 1)) {
							player.seekTo(target, true);
							currentSec = target;
						}
					} else if (st.status === 'paused' && pState === 1) {
						player.pauseVideo();
						player.seekTo(target, true);
						currentSec = target;
					}
				} catch {
					// Ignore
				}
			}
		}, 500);

		const onVisibility = () => {
			if (document.visibilityState === 'visible' && playerReady) {
				syncPlayerToState(untrack(() => ytState), true);
			}
		};
		document.addEventListener('visibilitychange', onVisibility);

		return () => {
			destroyed = true;
			clearInterval(timer);
			if (hideControlsTimer) clearTimeout(hideControlsTimer);
			if (autoplayGuardTimer) clearTimeout(autoplayGuardTimer);
			document.removeEventListener('visibilitychange', onVisibility);
			if (player) {
				try {
					player.destroy();
				} catch {
					// Ignore
				}
				player = null;
			}
		};
	});

	// React whenever RTDB ytState updates (new video, play/pause, seek)
	$effect(() => {
		const st = ytState;
		const key = `${st.videoId}|${st.status}|${st.positionSec}|${st.updatedAt}`;
		if (!playerReady || key === lastSyncKey) return;
		lastSyncKey = key;
		syncPlayerToState(st, true);
		bumpControlsVisibility();
	});
</script>

<section
	class={isFullscreen
		? 'fixed inset-0 z-[85] flex flex-col items-center justify-center bg-black'
		: 'relative z-20 mx-auto w-full max-w-[480px] shrink-0 px-3 pt-1 pb-1.5'}
>
	<div
		class={isFullscreen
			? 'relative aspect-video w-full max-w-[920px] overflow-hidden bg-black'
			: 'relative aspect-video w-full overflow-hidden rounded-[22px] border border-purple-300/25 bg-black shadow-[0_14px_34px_rgba(0,0,0,0.6)]'}
	>
		<!-- YouTube IFrame Mount Target -->
		<div bind:this={mountHostEl} class="h-full w-full"></div>

		<!-- Gesture Shield: prevents guests from tapping inside iframe to desync; toggles controls -->
		<button
			type="button"
			aria-label="Toggle video controls"
			onclick={() => {
				if (needsUnmuteTap) {
					handleToggleMute();
					return;
				}
				if (controlsVisible && ytState.status === 'playing') {
					controlsVisible = false;
				} else {
					bumpControlsVisibility();
				}
			}}
			class="absolute inset-0 z-10 cursor-pointer bg-transparent outline-none"
		></button>

		<!-- Top-Right Official YouTube Watermark Badge -->
		<div
			class="pointer-events-none absolute top-2.5 right-3 z-20 inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 backdrop-blur-sm"
		>
			<svg viewBox="0 0 28 20" class="h-3.5 w-5 shrink-0" aria-hidden="true">
				<path
					d="M27.4 3.1a3.5 3.5 0 0 0-2.5-2.5C22.7 0 14 0 14 0S5.3 0 3.1.6A3.5 3.5 0 0 0 .6 3.1C0 5.3 0 10 0 10s0 4.7.6 6.9a3.5 3.5 0 0 0 2.5 2.5C5.3 20 14 20 14 20s8.7 0 10.9-.6a3.5 3.5 0 0 0 2.5-2.5C28 14.7 28 10 28 10s0-4.7-.6-6.9Z"
					fill="#FF0000"
				/>
				<path d="M11.2 14.3 18.5 10l-7.3-4.3v8.6Z" fill="#FFFFFF" />
			</svg>
			<span class="text-[11px] font-black tracking-tight text-white">YouTube</span>
		</div>

		<!-- Top-Left Owner Quick Controls (Swap Video + Stop Stream) -->
		{#if isOwner && (controlsVisible || ytState.status === 'paused' || Boolean(playerError))}
			<div class="absolute top-2.5 left-2.5 z-30 flex items-center gap-1.5">
				<button
					type="button"
					disabled={isBusy}
					onclick={onOwnerChangeVideo}
					aria-label="Change YouTube URL"
					class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-white/20 bg-black/60 px-2.5 text-[10px] font-bold text-white backdrop-blur-md transition active:scale-95"
				>
					<Link2 class="h-3 w-3 text-fuchsia-300" />
					<span>Change</span>
				</button>

				<button
					type="button"
					disabled={isBusy}
					onclick={onOwnerStop}
					aria-label="Stop YouTube stream"
					class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-rose-400/40 bg-rose-600/75 text-white backdrop-blur-md transition active:scale-90"
				>
					<X class="h-3.5 w-3.5" strokeWidth={2.8} />
				</button>
			</div>
		{/if}

		<!-- Loading / Error / Tap-to-Unmute Center Overlays -->
		{#if playerError}
			<div
				class="absolute inset-0 z-25 flex flex-col items-center justify-center gap-2 bg-black/80 px-5 text-center backdrop-blur-xs"
			>
				<AlertCircle class="h-6 w-6 text-rose-400" />
				<p class="text-xs font-bold text-white">{playerError}</p>
				{#if isOwner}
					<button
						type="button"
						onclick={onOwnerChangeVideo}
						class="mt-1 cursor-pointer rounded-full bg-gradient-to-r from-[#a855f7] to-[#ff2e93] px-4 py-1.5 text-[11px] font-extrabold text-white active:scale-95"
					>
						Paste Another Link
					</button>
				{/if}
			</div>
		{:else if playerLoading}
			<div class="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/35">
				<Loader2 class="h-7 w-7 animate-spin text-white/90" />
			</div>
		{:else if needsUnmuteTap}
			<button
				type="button"
				onclick={handleToggleMute}
				class="absolute top-1/2 left-1/2 z-30 inline-flex -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-white/30 bg-black/75 px-3.5 py-2 text-xs font-extrabold text-white shadow-xl backdrop-blur-md active:scale-95"
			>
				<Volume2 class="h-4 w-4 text-amber-300" />
				<span>Tap to unmute video</span>
			</button>
		{/if}

		<!-- Floating Live Chat Overlay (Bottom-Left Inside Video Stage) -->
		{#if overlayChats.length > 0}
			<div
				class="pointer-events-none absolute right-14 bottom-11 left-2.5 z-20 flex flex-col items-start gap-1"
			>
				{#each overlayChats as msg (msg.id)}
					{@const senderAvatar = membersMap[msg.senderUid]?.avatarUrl ?? ''}
					<div
						class="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/15 bg-black/55 py-0.5 pr-2.5 pl-1 text-[11px] leading-tight text-white shadow-sm backdrop-blur-md"
					>
						{#if msg.type === 'gift'}
							<span
								class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-fuchsia-500/80"
							>
								<Gift class="h-2.5 w-2.5 text-amber-200" />
							</span>
							<span class="truncate font-bold text-amber-200">{msg.text}</span>
						{:else if msg.type === 'game' || msg.type === 'system'}
							<span class="truncate pl-1.5 font-bold text-emerald-200">{msg.text}</span>
						{:else}
							<div
								class="h-4 w-4 shrink-0 overflow-hidden rounded-full border border-white/35 bg-purple-900"
							>
								{#if senderAvatar}
									<img
										src={senderAvatar}
										alt=""
										draggable="false"
										class="h-full w-full object-cover"
									/>
								{:else}
									<div class="flex h-full w-full items-center justify-center">
										<UserRound class="h-2.5 w-2.5 text-purple-200" />
									</div>
								{/if}
							</div>
							<span class="shrink-0 font-extrabold text-fuchsia-300">{msg.senderName}</span>
							<span class="truncate text-white/95">{msg.text}</span>
						{/if}
					</div>
				{/each}
			</div>
		{/if}

		<!-- Bottom Scrubber + Controls Bar -->
		<div
			class="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/88 via-black/55 to-transparent px-2.5 pt-4 pb-2 transition-opacity duration-200 {controlsVisible ||
			ytState.status === 'paused' ||
			isScrubbing
				? 'opacity-100'
				: 'pointer-events-none opacity-0'}"
		>
			<!-- Red YouTube Progress / Seek Bar -->
			<div class="relative mb-1.5 flex h-3 items-center">
				<div class="relative h-1 w-full overflow-hidden rounded-full bg-white/30">
					<div
						class="h-full rounded-full bg-[#ff0033] transition-[width] duration-150"
						style:width="{progressPct}%"
					></div>
				</div>

				{#if isOwner && durationSec > 0}
					<div
						class="pointer-events-none absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ff0033] shadow-[0_0_8px_rgba(255,0,51,0.85)] ring-2 ring-white"
						style:left="{progressPct}%"
					></div>
					<input
						type="range"
						min="0"
						max={durationSec}
						step="1"
						value={displayedSec}
						oninput={handleScrubInput}
						onchange={handleScrubCommit}
						aria-label="Seek video"
						class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
					/>
				{/if}
			</div>

			<!-- Control Icons Row -->
			<div class="flex items-center justify-between gap-2 text-white">
				<div class="flex items-center gap-2">
					{#if isOwner}
						<button
							type="button"
							disabled={isBusy}
							onclick={handleTogglePlayPause}
							aria-label={ytState.status === 'playing' ? 'Pause video' : 'Play video'}
							class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition active:scale-90 disabled:opacity-50"
						>
							{#if ytState.status === 'playing'}
								<Pause class="h-3.5 w-3.5 fill-current" />
							{:else}
								<Play class="ml-0.5 h-3.5 w-3.5 fill-current" />
							{/if}
						</button>
					{/if}

					<button
						type="button"
						onclick={handleToggleMute}
						aria-label={isLocalMuted ? 'Unmute video' : 'Mute video'}
						class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition active:scale-90"
					>
						{#if isLocalMuted}
							<VolumeX class="h-3.5 w-3.5 text-rose-300" />
						{:else}
							<Volume2 class="h-3.5 w-3.5" />
						{/if}
					</button>

					<span class="font-mono text-[10.5px] font-bold text-white/90 tabular-nums">
						{formatVideoTime(displayedSec)} / {formatVideoTime(durationSec)}
					</span>

					{#if !isOwner}
						<span
							class="rounded-full bg-red-600/85 px-1.5 py-[1px] text-[8.5px] font-black tracking-wider text-white uppercase"
						>
							{ytState.status === 'playing' ? 'SYNC' : 'PAUSED'}
						</span>
					{/if}
				</div>

				<button
					type="button"
					onclick={handleToggleFullscreen}
					aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen video'}
					class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition active:scale-90"
				>
					{#if isFullscreen}
						<Minimize class="h-3.5 w-3.5" />
					{:else}
						<Maximize class="h-3.5 w-3.5" />
					{/if}
				</button>
			</div>
		</div>
	</div>
</section>
