<script lang="ts">
	import gsap from 'gsap';
	import {
		RACE_CAR_MAP,
		RACE_ROADS,
		RACE_ROAD_MAP,
		RACE_RTDB_CURRENT_PATH,
		computeRaceBetSlabs,
		fetchCarRaceHistory,
		fetchCarRaceState,
		formatRaceDiamonds,
		formatRaceOdds,
		getSpeedRankForRoad,
		parseCarRacePublicState,
		placeCarRaceBet,
		splitTotalBetAcrossCars,
		tickCarRace,
		type CarRaceHistoryRound,
		type CarRacePublicState,
		type RaceCarId,
		type RaceRoadId
	} from '#lib/carRace';
	import { rtdb } from '#lib/firebase';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import {
		ChevronLeft,
		Clock,
		Gem,
		HelpCircle,
		Loader2,
		Minus,
		Plus,
		Trophy,
		UserRound,
		Users
	} from '@lucide/svelte';
	import { onValue, ref as rtdbRef, type Unsubscribe } from 'firebase/database';

	type SubSheetKind = 'speed' | 'rules' | 'history' | null;

	// Full-height 3-lane track: 3 x 50px = 150px.
	// Seamless 480x360 (4:3) road SVGs render at exact 200x150px with repeat-x (zero stretching).
	const LANE_HEIGHT_PX = 50;
	const TRACK_HEIGHT_PX = LANE_HEIGHT_PX * 3;
	const CAR_LEN_PX = 62;
	const TICK_INTERVAL_MS = 1800;

	let {
		open = $bindable(false),
		roomId = '',
		onToast
	}: {
		open?: boolean;
		roomId?: string;
		onToast: (msg: string) => void;
	} = $props();

	let raceState = $state<CarRacePublicState | null>(null);
	let walletBalance = $state(0);
	let myBets = $state<Record<string, number>>({});
	let isLoading = $state(false);
	let loadError = $state('');

	let selectedCarIds = $state<RaceCarId[]>([]);
	let selectedSlabIndex = $state(0);
	let isPlacingBet = $state(false);

	let activeSubSheet = $state<SubSheetKind>(null);
	let speedRankRoadId = $state<RaceRoadId>('highway');

	let historyRounds = $state<CarRaceHistoryRound[]>([]);
	let historyLoading = $state(false);
	let historyError = $state('');
	let selectedHistoryRoundId = $state('');

	let nowServerMs = $state(Date.now());

	// Direct DOM refs animated by GSAP at 60fps (zero Svelte reactivity re-renders during race)
	let carMoverEls = $state<(HTMLDivElement | null)[]>([null, null, null]);

	// Non-reactive internal sync guards
	let serverOffsetMs = 0;
	let rtdbOffsetReady = false;
	let lastRoundId = '';
	let syncedResultRoundId = '';
	let tickInFlight = false;
	let lastBoundaryTriggerKey = '';
	let preloadedRoads = false;

	let slabs = $derived(computeRaceBetSlabs(walletBalance));
	let safeSlabIndex = $derived(
		slabs.length > 0 ? Math.min(Math.max(0, selectedSlabIndex), slabs.length - 1) : 0
	);
	let stagedTotal = $derived(
		selectedCarIds.length > 0 && slabs.length > 0 ? slabs[safeSlabIndex] : 0
	);
	let stagedSplit = $derived(splitTotalBetAcrossCars(stagedTotal, selectedCarIds));

	let revealedRoadSpec = $derived(
		raceState ? RACE_ROAD_MAP[raceState.revealedRoad] ?? RACE_ROAD_MAP.highway : null
	);
	let speedRankList = $derived(getSpeedRankForRoad(speedRankRoadId));
	let speedRankRoadSpec = $derived(RACE_ROAD_MAP[speedRankRoadId] ?? RACE_ROAD_MAP.highway);

	let bettingRemSec = $derived.by(() => {
		if (!raceState || raceState.phase !== 'betting') return 0;
		return Math.max(0, Math.ceil((raceState.bettingEndMs - nowServerMs) / 1000));
	});

	let resultRemSec = $derived.by(() => {
		if (!raceState || raceState.phase !== 'result' || !raceState.resultEndAtMs) return 0;
		return Math.max(0, Math.ceil((raceState.resultEndAtMs - nowServerMs) / 1000));
	});

	let launchRemainMs = $derived.by(() => {
		if (!raceState || raceState.phase !== 'racing' || !raceState.raceStartAtMs) return 0;
		return Math.max(0, raceState.raceStartAtMs - nowServerMs);
	});

	let activeLightIndex = $derived.by(() => {
		if (launchRemainMs <= 0) return -1;
		if (launchRemainMs > 800) return 0; // Red
		if (launchRemainMs > 400) return 1; // Yellow
		return 2; // Green
	});

	let myRoundTotalBet = $derived(
		Object.values(myBets).reduce((sum, val) => sum + (Number(val) || 0), 0)
	);

	let myRoundWinAmount = $derived.by(() => {
		if (!raceState || raceState.phase !== 'result' || !raceState.winnerCarId) return 0;
		const winBet = Number(myBets[raceState.winnerCarId] ?? 0);
		const odds = Number(raceState.winnerOdds ?? 0);
		if (winBet <= 0 || odds <= 0) return 0;
		return Math.floor(winBet * odds);
	});

	let activeHistoryRound = $derived(
		historyRounds.find((r) => r.roundId === selectedHistoryRoundId) ?? historyRounds[0] ?? null
	);

	function preloadRoadTextures() {
		if (preloadedRoads || typeof Image === 'undefined') return;
		preloadedRoads = true;
		for (const road of RACE_ROADS) {
			const img = new Image();
			img.src = road.textureUrl;
		}
	}

	function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {});
	}

	// Exposed to parent route for exact Android hardware Back button priority
	export function handleBackPress(): boolean {
		if (!open) return false;
		tapHaptic(ImpactStyle.Light);
		if (activeSubSheet !== null) {
			activeSubSheet = null;
			return true;
		}
		open = false;
		return true;
	}

	function closeMainSheet() {
		if (activeSubSheet !== null) return;
		tapHaptic(ImpactStyle.Light);
		open = false;
	}

	function closeSubSheet() {
		tapHaptic(ImpactStyle.Light);
		activeSubSheet = null;
	}

	function fireTickNow() {
		if (tickInFlight) return;
		tickInFlight = true;
		void tickCarRace()
			.then((res) => {
				if (!open) return;
				walletBalance = res.walletBalance;
				applyIncomingState(res.state, res.serverTimeMs);
			})
			.catch(() => {})
			.finally(() => {
				tickInFlight = false;
			});
	}

	function applyIncomingState(next: CarRacePublicState, serverTimeMs?: number) {
		if (!rtdbOffsetReady && serverTimeMs && Number.isFinite(serverTimeMs)) {
			serverOffsetMs = serverTimeMs - Date.now();
		}

		const prevPhase = raceState?.phase;
		const roundChanged = Boolean(lastRoundId && next.roundId !== lastRoundId);

		if (roundChanged) {
			myBets = {};
			selectedCarIds = [];
			selectedSlabIndex = 0;
			syncedResultRoundId = '';
			lastBoundaryTriggerKey = '';
		}

		lastRoundId = next.roundId;
		raceState = next;

		if (next.phase !== 'betting' && selectedCarIds.length > 0) {
			selectedCarIds = [];
			selectedSlabIndex = 0;
		}

		if (next.phase === 'result' && prevPhase !== 'result' && syncedResultRoundId !== next.roundId) {
			syncedResultRoundId = next.roundId;
			void fetchCarRaceState()
				.then((res) => {
					if (res.state.roundId === raceState?.roundId) {
						walletBalance = res.walletBalance;
						myBets = res.myBets;
					}
				})
				.catch(() => {});
		}
	}

	async function loadInitialRace() {
		isLoading = true;
		loadError = '';
		try {
			const res = await fetchCarRaceState();
			walletBalance = res.walletBalance;
			myBets = res.myBets;
			applyIncomingState(res.state, res.serverTimeMs);
		} catch (err: unknown) {
			loadError = err instanceof Error ? err.message : 'Unable to load Vibe Race.';
		} finally {
			isLoading = false;
		}
	}

	async function openHistorySheet() {
		tapHaptic(ImpactStyle.Light);
		activeSubSheet = 'history';
		historyLoading = true;
		historyError = '';
		try {
			const list = await fetchCarRaceHistory();
			historyRounds = list;
			if (list.length > 0 && !list.some((r) => r.roundId === selectedHistoryRoundId)) {
				selectedHistoryRoundId = list[0].roundId;
			}
		} catch (err: unknown) {
			historyError = err instanceof Error ? err.message : 'Unable to load history.';
		} finally {
			historyLoading = false;
		}
	}

	function openSpeedSheet(roadId: RaceRoadId) {
		tapHaptic(ImpactStyle.Light);
		speedRankRoadId = roadId;
		activeSubSheet = 'speed';
	}

	function openRulesSheet() {
		tapHaptic(ImpactStyle.Light);
		activeSubSheet = 'rules';
	}

	function toggleCarSelection(carId: RaceCarId) {
		if (!raceState || raceState.phase !== 'betting' || isPlacingBet) return;
		if (walletBalance <= 0) {
			notifyHaptic(NotificationType.Warning);
			onToast('Insufficient diamonds balance.');
			return;
		}
		tapHaptic(ImpactStyle.Light);
		if (selectedCarIds.includes(carId)) {
			selectedCarIds = selectedCarIds.filter((id) => id !== carId);
			if (selectedCarIds.length === 0) {
				selectedSlabIndex = 0;
			}
		} else {
			selectedCarIds = [...selectedCarIds, carId];
		}
	}

	function stepBetSlab(delta: number) {
		if (!raceState || raceState.phase !== 'betting' || isPlacingBet) return;
		if (slabs.length === 0) {
			onToast('Insufficient diamonds balance.');
			return;
		}
		if (selectedCarIds.length === 0) {
			onToast('Tap a car first to select.');
			return;
		}
		const nextIdx = Math.min(Math.max(0, safeSlabIndex + delta), slabs.length - 1);
		if (nextIdx !== safeSlabIndex) {
			tapHaptic(ImpactStyle.Light);
			selectedSlabIndex = nextIdx;
		}
	}

	async function handlePlaceBet() {
		if (!raceState || raceState.phase !== 'betting' || isPlacingBet) return;
		if (selectedCarIds.length === 0 || stagedTotal <= 0) {
			onToast('Select a car to place a bet.');
			return;
		}
		if (walletBalance < stagedTotal) {
			notifyHaptic(NotificationType.Error);
			onToast('Insufficient diamonds balance.');
			return;
		}

		isPlacingBet = true;
		tapHaptic(ImpactStyle.Medium);

		try {
			const res = await placeCarRaceBet(raceState.roundId, stagedSplit, roomId);
			walletBalance = res.walletBalance;
			myBets = res.myBets;
			selectedCarIds = [];
			selectedSlabIndex = 0;
			notifyHaptic(NotificationType.Success);
			onToast(`Bet placed: ${formatRaceDiamonds(res.totalBet)} diamonds`);
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			onToast(err instanceof Error ? err.message : 'Could not place bet.');
		} finally {
			isPlacingBet = false;
		}
	}

	// Main lifecycle when Vibe Race sheet opens/closes
	$effect(() => {
		if (!open) {
			activeSubSheet = null;
			selectedCarIds = [];
			selectedSlabIndex = 0;
			return;
		}

		let cancelled = false;
		const unsubs: Unsubscribe[] = [];

		preloadRoadTextures();
		void loadInitialRace();

		unsubs.push(
			onValue(
				rtdbRef(rtdb, '.info/serverTimeOffset'),
				(snap) => {
					const val = snap.val();
					if (typeof val === 'number' && Number.isFinite(val)) {
						serverOffsetMs = val;
						rtdbOffsetReady = true;
					}
				},
				() => {}
			)
		);

		unsubs.push(
			onValue(
				rtdbRef(rtdb, RACE_RTDB_CURRENT_PATH),
				(snap) => {
					if (cancelled || !snap.exists()) return;
					const parsed = parseCarRacePublicState(snap.val());
					if (parsed) {
						applyIncomingState(parsed);
					}
				},
				() => {}
			)
		);

		const tickTimer = setInterval(() => {
			if (cancelled || !raceState) return;
			fireTickNow();
		}, TICK_INTERVAL_MS);

		const clockTimer = setInterval(() => {
			if (cancelled) return;
			const now = Date.now() + serverOffsetMs;
			nowServerMs = now;

			const cur = raceState;
			if (!cur) return;

			if (cur.phase === 'betting' && cur.bettingEndMs > 0 && now >= cur.bettingEndMs) {
				const key = `${cur.roundId}_bet_end`;
				if (lastBoundaryTriggerKey !== key) {
					lastBoundaryTriggerKey = key;
					fireTickNow();
				}
			} else if (cur.phase === 'racing' && cur.raceEndAtMs && now >= cur.raceEndAtMs) {
				const key = `${cur.roundId}_race_end`;
				if (lastBoundaryTriggerKey !== key) {
					lastBoundaryTriggerKey = key;
					fireTickNow();
				}
			} else if (cur.phase === 'result' && cur.resultEndAtMs && now >= cur.resultEndAtMs) {
				const key = `${cur.roundId}_result_end`;
				if (lastBoundaryTriggerKey !== key) {
					lastBoundaryTriggerKey = key;
					fireTickNow();
				}
			}
		}, 150);

		return () => {
			cancelled = true;
			clearInterval(tickTimer);
			clearInterval(clockTimer);
			for (const unsub of unsubs) unsub();
		};
	});

	// Clean, pure 60fps GSAP linear timeline (constant speed per road, zero bounce/vibration/effects)
	$effect(() => {
		const active = raceState;
		if (
			!open ||
			!active ||
			active.phase !== 'racing' ||
			!active.segments ||
			active.segments.length < 3 ||
			!active.tracks
		) {
			return;
		}

		const movers = [carMoverEls[0], carMoverEls[1], carMoverEls[2]];
		if (!movers[0]) return;

		const segments = active.segments;
		const tracks = active.tracks;
		const cars = active.cars;
		const startAtMs = active.raceStartAtMs ?? 0;
		const winDurationSec = (active.winnerDurationMs ?? 8500) / 1000;
		const roundId = active.roundId;

		const p0 = segments[0].pct;
		const p1 = p0 + segments[1].pct;

		const tl = gsap.timeline({ paused: true });

		cars.forEach((car, idx) => {
			const mover = movers[idx];
			const tr = tracks[car.carId];
			if (!mover || !tr) return;

			const s1Sec = Math.max(0.05, tr.s1Ms / 1000);
			const s2Sec = Math.max(s1Sec + 0.05, tr.s2Ms / 1000);
			const finSec = Math.max(s2Sec + 0.05, tr.finishMs / 1000);

			const d1 = s1Sec;
			const d2 = s2Sec - s1Sec;
			const d3 = finSec - s2Sec;

			gsap.set(mover, { xPercent: 0, force3D: true });

			// Pure linear velocity inside each road segment -> zero artificial braking/jerks
			tl.to(mover, { xPercent: p0, duration: d1, ease: 'none' }, 0);
			tl.to(mover, { xPercent: p1, duration: d2, ease: 'none' }, s1Sec);
			tl.to(mover, { xPercent: 100, duration: d3, ease: 'none' }, s2Sec);
		});

		let rafId = 0;
		const tick = () => {
			const elapsedSec = (Date.now() + serverOffsetMs - startAtMs) / 1000;
			const clampedSec = Math.max(0, Math.min(elapsedSec, winDurationSec));
			tl.time(clampedSec, false);

			if (elapsedSec >= winDurationSec) {
				const key = `${roundId}_winner_cross`;
				if (lastBoundaryTriggerKey !== key) {
					lastBoundaryTriggerKey = key;
					fireTickNow();
				}
				return;
			}
			rafId = requestAnimationFrame(tick);
		};

		rafId = requestAnimationFrame(tick);
		return () => {
			cancelAnimationFrame(rafId);
			tl.kill();
		};
	});
</script>

{#if open}
	<!-- Main Vibe Race Backdrop (tap outside closes Vibe Race; NO blur, NO X button) -->
	<button
		type="button"
		aria-label="Close Vibe Race"
		onclick={closeMainSheet}
		class="fixed inset-0 z-[75] bg-black/40 transition-opacity"
	></button>

	<!-- Main Vibe Race Portrait Bottom Sheet (Solid Dark Arcade Navy Theme) -->
	<div
		class="pointer-events-none fixed inset-x-0 bottom-0 z-[76] flex justify-center select-none"
		role="dialog"
		aria-modal="true"
		aria-label="Vibe Race"
	>
		<div
			class="vibe-sheet-up pointer-events-auto relative w-full max-w-[480px] overflow-visible rounded-t-[26px] border-t border-white/15 bg-[#14102c] px-3 pt-9 pb-[max(0.9rem,env(safe-area-inset-bottom))] text-white shadow-[0_-18px_50px_rgba(0,0,0,0.78)]"
		>
			<!-- Protruding Login-Style Brand Mark on Top Left -->
			<div
				class="pointer-events-none absolute -top-5 left-3.5 z-20 flex items-center gap-1 rounded-2xl border border-pink-300/30 bg-[#1c153c] px-2.5 py-1 shadow-[0_8px_20px_rgba(255,46,147,0.35)]"
			>
				<span class="text-base leading-none font-black tracking-tight">
					<span class="text-white">Vibe</span><span
						class="bg-gradient-to-r from-[#ff2e93] via-[#ff4da6] to-[#ff85c8] bg-clip-text text-transparent"
						>Race</span
					>
				</span>
				<span class="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff2e93] shadow-[0_0_8px_#ff2e93]"
				></span>
			</div>

			<!-- Host Girl Character Overlapping Center Top Edge -->
			<div class="pointer-events-none absolute -top-[68px] left-1/2 z-10 -translate-x-1/2">
				<img
					src="/vibe-live.webp"
					alt="VibeLive Host"
					draggable="false"
					class="host-avatar-feather h-[88px] w-auto object-contain drop-shadow-[0_10px_20px_rgba(255,46,147,0.42)]"
				/>
			</div>

			<!-- Top Right: Previous Results & Circular ? Rules Buttons -->
			<div class="absolute -top-4 right-3.5 z-20 flex items-center gap-2">
				<button
					type="button"
					onclick={openHistorySheet}
					aria-label="Previous Results"
					class="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-[#1e1845] text-white shadow-[0_6px_14px_rgba(0,0,0,0.45)] transition active:scale-90"
				>
					<Clock class="h-4 w-4 text-[#ffd34d]" strokeWidth={2.4} />
				</button>

				<button
					type="button"
					onclick={openRulesSheet}
					aria-label="Game Rules"
					class="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-[#1e1845] text-white shadow-[0_6px_14px_rgba(0,0,0,0.45)] transition active:scale-90"
				>
					<HelpCircle class="h-4 w-4 text-[#ffd34d]" strokeWidth={2.4} />
				</button>
			</div>

			{#if isLoading && !raceState}
				<div class="flex h-[320px] flex-col items-center justify-center gap-2.5 text-white/75">
					<Loader2 class="h-7 w-7 animate-spin text-[#ff2e93]" />
					<p class="text-xs font-bold tracking-wide">Loading Vibe Race...</p>
				</div>
			{:else if loadError && !raceState}
				<div class="flex h-[300px] flex-col items-center justify-center gap-3 px-6 text-center">
					<p class="text-xs font-semibold text-rose-300">{loadError}</p>
					<button
						type="button"
						onclick={() => void loadInitialRace()}
						class="rounded-full bg-gradient-to-r from-[#ff2e93] to-[#a855f7] px-5 py-2 text-xs font-extrabold text-white shadow-md active:scale-95"
					>
						Retry
					</button>
				</div>
			{:else if raceState}
				<!-- 1. Top Stats Row: Participants | Total Pool | Timer | My Diamonds Balance -->
				<div class="flex items-center justify-between gap-1.5 pb-2.5">
					<div class="flex items-center gap-1.5">
						<div
							class="inline-flex h-8 items-center gap-2 rounded-full border border-white/10 bg-[#1c1740] px-3 text-xs font-black tabular-nums"
						>
							<span class="inline-flex items-center gap-1 text-white">
								<Users class="h-3.5 w-3.5 text-white/75" />
								{raceState.participantsCount}
							</span>
							<span class="h-3 w-px bg-white/15"></span>
							<span class="inline-flex items-center gap-1 text-[#ffd34d]">
								<Gem class="h-3.5 w-3.5 text-[#ffd34d]" />
								{formatRaceDiamonds(raceState.totalPool)}
							</span>
						</div>

						{#if raceState.phase === 'betting'}
							<div
								class="inline-flex h-8 min-w-[40px] items-center justify-center rounded-full border px-2 text-xs font-black tabular-nums {bettingRemSec <=
								5
									? 'animate-pulse border-rose-400/70 bg-rose-600 text-white'
									: 'border-white/15 bg-[#1c1740] text-white'}"
							>
								{bettingRemSec}s
							</div>
						{:else if raceState.phase === 'racing'}
							<div
								class="inline-flex h-8 items-center justify-center rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2.5 text-[10px] font-black tracking-wider text-emerald-300 uppercase"
							>
								LIVE
							</div>
						{:else}
							<div
								class="inline-flex h-8 min-w-[40px] items-center justify-center rounded-full border border-amber-300/40 bg-amber-500/15 px-2 text-xs font-black text-[#ffd34d] tabular-nums"
							>
								{resultRemSec}s
							</div>
						{/if}
					</div>

					<!-- Available Diamonds Box -->
					<div
						class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-amber-300/35 bg-[#1c1740] px-2.5 text-xs font-black text-white tabular-nums"
					>
						<Gem class="h-3.5 w-3.5 text-[#ffd34d]" />
						<span>{formatRaceDiamonds(walletBalance)}</span>
					</div>
				</div>

				{#if raceState.phase === 'betting'}
					<!-- 2A. Road Tags Row (2 hidden ???, 1 revealed name) -->
					<div class="grid grid-cols-3 gap-1.5 pb-1.5">
						{#each [0, 1, 2] as slotIdx (slotIdx)}
							{@const isRevealed = slotIdx === raceState.revealedSlot}
							{#if isRevealed && revealedRoadSpec}
								<button
									type="button"
									onclick={() => openSpeedSheet(revealedRoadSpec.id)}
									class="race-chevron flex h-7 items-center justify-center gap-1 bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 px-2 text-[11px] font-black text-[#220a14] shadow-sm transition active:scale-95"
								>
									<span class="truncate">{revealedRoadSpec.shortName}</span>
								</button>
							{:else}
								<div
									class="race-chevron flex h-7 items-center justify-center bg-[#231d4d] text-xs font-black tracking-widest text-white/45"
								>
									???
								</div>
							{/if}
						{/each}
					</div>

					<!-- 2B. Track Preview Banner (roads-show/ on revealed slot; tappable for Speed Rank) -->
					<div
						class="mb-2.5 grid h-[62px] grid-cols-3 overflow-hidden rounded-xl border border-white/12 bg-[#1c1740]"
					>
						{#each [0, 1, 2] as slotIdx (slotIdx)}
							{@const isRevealed = slotIdx === raceState.revealedSlot}
							{#if isRevealed && revealedRoadSpec}
								<button
									type="button"
									onclick={() => openSpeedSheet(revealedRoadSpec.id)}
									aria-label="View speed ranking for {revealedRoadSpec.name}"
									class="group relative h-full w-full overflow-hidden border-x border-amber-300/60 outline-none active:brightness-90"
								>
									<img
										src={revealedRoadSpec.bannerUrl}
										alt={revealedRoadSpec.name}
										draggable="false"
										class="h-full w-full object-cover"
									/>
									<span
										class="absolute right-1 bottom-1 rounded bg-black/75 px-1.5 py-[1px] text-[8px] font-extrabold tracking-wide text-[#ffd34d] uppercase"
									>
										Speed
									</span>
								</button>
							{:else}
								<div
									class="flex h-full w-full items-center justify-center gap-2 border-r border-white/10 bg-[#201a46] text-sm font-black text-white/25 last:border-r-0"
								>
									<span>→</span>
									<span>→</span>
								</div>
							{/if}
						{/each}
					</div>

					<!-- 3. Three Dark Arcade Car Betting Cards -->
					<div class="grid grid-cols-3 gap-2">
						{#each raceState.cars as car (car.carId)}
							{@const spec = RACE_CAR_MAP[car.carId]}
							{@const isSelected = selectedCarIds.includes(car.carId)}
							{@const stagedForCar = stagedSplit[car.carId] ?? 0}
							{@const placedForCar = Number(myBets[car.carId] ?? 0)}
							{@const displayCardBet = placedForCar + stagedForCar}
							<button
								type="button"
								onclick={() => toggleCarSelection(car.carId)}
								class="relative flex flex-col overflow-hidden rounded-2xl border bg-[#1c1740] text-white transition-all outline-none active:scale-[0.97] {isSelected
									? 'border-[#ff2e93] shadow-[0_0_16px_rgba(255,46,147,0.48)] ring-1 ring-[#ff2e93]'
									: placedForCar > 0
										? 'border-emerald-400/60'
										: 'border-white/12'}"
							>
								<!-- Top Odds Pill -->
								<div class="flex w-full items-center justify-start px-1.5 pt-1.5">
									<span
										class="rounded-full bg-white/12 px-1.5 py-[1px] text-[9px] font-black text-sky-300 tabular-nums"
									>
										{formatRaceOdds(car.dynamicOdds)}/{formatRaceOdds(car.standardOdds)}
									</span>
								</div>

								<!-- Side-View Car Image -->
								<div class="flex h-[64px] w-full items-center justify-center px-1 py-0.5">
									<img
										src={spec.sideImageUrl}
										alt={car.name}
										draggable="false"
										class="h-full w-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.55)]"
									/>
								</div>

								<!-- Name & Realtime Total Car Pool -->
								<p class="truncate px-1 text-center text-[11px] leading-tight font-extrabold text-white/90">
									{car.name}
								</p>
								<div
									class="mt-0.5 mb-1.5 flex items-center justify-center gap-0.5 text-[10px] font-black text-[#ffd34d] tabular-nums"
								>
									<Gem class="h-2.5 w-2.5 text-[#ffd34d]" />
									<span>{formatRaceDiamonds(car.pool)}</span>
								</div>

								<!-- Bottom Bet Box: Shows Placed + Staged Total -->
								<div
									class="flex h-6 w-full items-center justify-center gap-1 text-[11px] font-black text-white tabular-nums {isSelected
										? 'bg-gradient-to-r from-[#ff2e93] to-[#a855f7]'
										: placedForCar > 0
											? 'bg-emerald-600/90'
											: 'bg-white/10 text-white/80'}"
								>
									<Gem class="h-2.5 w-2.5 text-[#ffd34d]" />
									<span>{formatRaceDiamonds(displayCardBet)}</span>
								</div>
							</button>
						{/each}
					</div>

					<!-- 4. Bottom Bet Controls: - [Staged New Bet] +  &  Instant BET -->
					<div class="mt-3 flex items-center justify-between gap-2.5">
						<div
							class="flex h-11 flex-1 items-center justify-between overflow-hidden rounded-xl border border-white/15 bg-[#1c1740]"
						>
							<button
								type="button"
								onclick={() => stepBetSlab(-1)}
								disabled={isPlacingBet}
								aria-label="Decrease bet"
								class="flex h-full w-11 items-center justify-center bg-[#292259] text-[#ffd34d] transition active:brightness-125 disabled:opacity-45"
							>
								<Minus class="h-4 w-4" strokeWidth={3} />
							</button>

							<div class="flex flex-1 items-center justify-center gap-1.5 px-2 text-sm font-black text-white tabular-nums">
								<Gem class="h-4 w-4 text-[#ffd34d]" />
								<span>{formatRaceDiamonds(stagedTotal)}</span>
							</div>

							<button
								type="button"
								onclick={() => stepBetSlab(1)}
								disabled={isPlacingBet}
								aria-label="Increase bet"
								class="flex h-full w-11 items-center justify-center bg-[#292259] text-[#ffd34d] transition active:brightness-125 disabled:opacity-45"
							>
								<Plus class="h-4 w-4" strokeWidth={3} />
							</button>
						</div>

						<button
							type="button"
							disabled={isPlacingBet || stagedTotal <= 0}
							onclick={() => void handlePlaceBet()}
							class="flex h-11 w-[112px] shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-[#ff2e93] via-[#ec4899] to-[#a855f7] text-sm font-black tracking-wider text-white uppercase shadow-[0_6px_18px_rgba(255,46,147,0.45)] transition active:scale-95 disabled:opacity-40"
						>
							{#if isPlacingBet}
								<Loader2 class="h-4 w-4 animate-spin" />
							{:else}
								BET
							{/if}
						</button>
					</div>
				{:else if raceState.phase === 'racing' && raceState.segments}
					<!-- LIVE RACING PHASE: Dark Summary Strip -->
					<div class="mb-2.5 grid grid-cols-3 gap-1.5">
						{#each raceState.cars as car (car.carId)}
							{@const spec = RACE_CAR_MAP[car.carId]}
							{@const placedForCar = Number(myBets[car.carId] ?? 0)}
							<div
								class="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1c1740] px-1.5 py-1.5"
							>
								<img
									src={spec.sideImageUrl}
									alt={car.name}
									draggable="false"
									class="h-7 w-9 shrink-0 object-contain"
								/>
								<div class="min-w-0 flex-1 leading-tight">
									<p class="flex items-center gap-0.5 text-[10px] font-black text-white tabular-nums">
										<Gem class="h-2.5 w-2.5 shrink-0 text-[#ffd34d]" />
										<span class="whitespace-nowrap">{formatRaceDiamonds(car.pool)}</span>
									</p>
									<p class="mt-0.5 flex items-center gap-0.5 text-[9px] font-bold tabular-nums {placedForCar > 0 ? 'text-[#ffd34d]' : 'text-white/45'}">
										<UserRound class="h-2.5 w-2.5 shrink-0" />
										<span class="whitespace-nowrap">{formatRaceDiamonds(placedForCar)}</span>
									</p>
								</div>
							</div>
						{/each}
					</div>

					<!-- FULL-HEIGHT SEAMLESS 2D VECTOR RACE TRACK (ZeepLive Style, Zero Stretch, Smooth GSAP Cars) -->
					<div class="relative overflow-hidden rounded-xl border border-white/15 bg-[#0e0c1d] shadow-2xl">
						<!-- Top Red/White Racing Curb -->
						<div class="race-curb h-2 w-full"></div>

						<div class="relative flex w-full" style="height: {TRACK_HEIGHT_PX}px;">
							<!-- Start Checkered Line -->
							<div class="race-checkers h-full w-3.5 shrink-0"></div>

							<!-- Single Full-Height Track Surface (3 Horizontal Road Segments, Seamless repeat-x) -->
							<div class="relative flex h-full flex-1 overflow-hidden">
								{#each raceState.segments as seg (seg.slot)}
									<div
										class="h-full shrink-0"
										style:width="{seg.pct}%"
										style:background-image="url('{RACE_ROAD_MAP[seg.road]?.textureUrl ?? ''}')"
										style:background-size="auto 100%"
										style:background-repeat="repeat-x"
										style:background-position="left center"
									></div>
								{/each}

								<!-- 3 Car Lanes Overlaid Exactly Aligned With SVG 1/3 & 2/3 Dividers -->
								{#each raceState.cars as car, idx (car.carId)}
									{@const spec = RACE_CAR_MAP[car.carId]}
									<div
										class="pointer-events-none absolute inset-x-0"
										style="top: {idx * LANE_HEIGHT_PX}px; height: {LANE_HEIGHT_PX}px;"
									>
										<!-- Rail width = 100% - CAR_LEN_PX so xPercent 0..100 finishes right at checkered edge -->
										<div
											class="relative h-full"
											style="width: calc(100% - {CAR_LEN_PX}px);"
										>
											<div
												bind:this={carMoverEls[idx]}
												class="relative flex h-full w-full items-center will-change-transform"
											>
												<div
													class="flex items-center justify-center"
													style="width: {CAR_LEN_PX}px; height: {LANE_HEIGHT_PX}px;"
												>
													<img
														src={spec.topImageUrl}
														alt={car.name}
														draggable="false"
														class="h-[38px] w-[60px] shrink-0 object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.68)]"
													/>
												</div>
											</div>
										</div>
									</div>
								{/each}

								<!-- Launch Traffic Signal Overlay (Red -> Yellow -> Green) -->
								{#if activeLightIndex >= 0}
									<div class="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/30">
										<div
											class="flex items-center gap-2.5 rounded-2xl border border-white/25 bg-zinc-950/95 px-3.5 py-2 shadow-2xl"
										>
											<span
												class="h-7 w-7 rounded-full transition-all {activeLightIndex === 0
													? 'bg-rose-500 shadow-[0_0_16px_#f43f5e]'
													: 'bg-zinc-700'}"
											></span>
											<span
												class="h-7 w-7 rounded-full transition-all {activeLightIndex === 1
													? 'bg-amber-400 shadow-[0_0_16px_#fbbf24]'
													: 'bg-zinc-700'}"
											></span>
											<span
												class="h-7 w-7 rounded-full transition-all {activeLightIndex === 2
													? 'bg-emerald-400 shadow-[0_0_16px_#34d399]'
													: 'bg-zinc-700'}"
											></span>
										</div>
									</div>
								{/if}
							</div>

							<!-- Finish Checkered Line -->
							<div class="race-checkers h-full w-3.5 shrink-0"></div>
						</div>

						<!-- Bottom Red/White Racing Curb -->
						<div class="race-curb h-2 w-full"></div>
					</div>
				{:else}
					<!-- PURE RESULT PHASE (Instant winner display, no % or tier labels) -->
					{@const winSpec = raceState.winnerCarId ? RACE_CAR_MAP[raceState.winnerCarId] : null}
					<div
						class="rounded-2xl border border-white/12 bg-[#1c1740] p-4 text-center shadow-inner"
					>
						<div class="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-0.5 text-[10px] font-black tracking-wider text-[#ffd34d] uppercase">
							<Trophy class="h-3.5 w-3.5" />
							<span>Round #{raceState.roundNumber} Winner</span>
						</div>

						{#if winSpec}
							<div class="mx-auto my-2.5 flex h-24 w-48 items-center justify-center">
								<img
									src={winSpec.sideImageUrl}
									alt={winSpec.name}
									draggable="false"
									class="h-full w-full object-contain drop-shadow-[0_10px_22px_rgba(255,211,77,0.45)]"
								/>
							</div>
							<p class="text-xl font-black text-white">{winSpec.name}</p>
							<p class="mt-0.5 text-xs font-extrabold text-[#ffd34d] tabular-nums">
								Winning Odds: {formatRaceOdds(raceState.winnerOdds ?? 0)}x
							</p>
						{/if}

						{#if myRoundTotalBet > 0}
							<div
								class="mt-3.5 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#14102c] p-2.5 text-xs font-extrabold tabular-nums"
							>
								<div class="flex flex-col items-center">
									<span class="text-[10px] font-semibold text-white/55 uppercase">Your Bet</span>
									<span class="mt-0.5 inline-flex items-center gap-1 text-white">
										<Gem class="h-3.5 w-3.5 text-[#ffd34d]" />
										{formatRaceDiamonds(myRoundTotalBet)}
									</span>
								</div>
								<div class="flex flex-col items-center border-l border-white/10">
									<span class="text-[10px] font-semibold text-white/55 uppercase">Win</span>
									<span class="mt-0.5 inline-flex items-center gap-1 text-[#ffd34d]">
										<Gem class="h-3.5 w-3.5 text-[#ffd34d]" />
										{formatRaceDiamonds(myRoundWinAmount)}
									</span>
								</div>
							</div>
						{/if}
					</div>
				{/if}
			{/if}
		</div>
	</div>

	<!-- SUB-SHEET: Only closes this sub-sheet on outside tap, < arrow, or Back button (NO blur) -->
	{#if activeSubSheet !== null}
		<button
			type="button"
			aria-label="Close popup"
			onclick={closeSubSheet}
			class="fixed inset-0 z-[85] bg-black/45"
		></button>

		<div
			class="pointer-events-none fixed inset-x-0 bottom-0 z-[86] flex justify-center select-none"
			role="dialog"
			aria-modal="true"
		>
			<div
				class="vibe-sheet-up pointer-events-auto flex max-h-[68dvh] w-full max-w-[480px] flex-col rounded-t-[26px] border-t border-white/15 bg-[#14102c] text-white shadow-2xl"
			>
				<!-- Sub-sheet Header with Left < Arrow -->
				<div class="flex shrink-0 items-center justify-between border-b border-white/10 px-3 py-3">
					<button
						type="button"
						onclick={closeSubSheet}
						aria-label="Back to Vibe Race"
						class="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white active:scale-90"
					>
						<ChevronLeft class="h-5 w-5" />
					</button>

					<h3 class="text-sm font-black tracking-wide text-white">
						{#if activeSubSheet === 'speed'}
							Speed Rank
						{:else if activeSubSheet === 'rules'}
							Rules
						{:else}
							Previous 20 Results
						{/if}
					</h3>

					<span class="h-8 w-8"></span>
				</div>

				<div class="flex-1 overflow-y-auto px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
					{#if activeSubSheet === 'speed'}
						<!-- Local Zero-Cost Speed Rank for ONLY the tapped visible road -->
						<div class="relative mb-3 h-12 w-full overflow-hidden rounded-xl border border-white/15">
							<img
								src={speedRankRoadSpec.bannerUrl}
								alt={speedRankRoadSpec.name}
								draggable="false"
								class="h-full w-full object-cover"
							/>
						</div>

						<div class="space-y-1.5">
							{#each speedRankList as row (row.car.id)}
								<div
									class="flex items-center justify-between rounded-xl px-3 py-2 {row.rank % 2 === 1
										? 'bg-[#1c1740]'
										: 'bg-white/[0.04]'}"
								>
									<div class="flex min-w-0 items-center gap-3">
										<span class="w-5 font-mono text-xs font-extrabold text-white/60">
											{String(row.rank).padStart(2, '0')}
										</span>
										<img
											src={row.car.sideImageUrl}
											alt={row.car.name}
											draggable="false"
											class="h-8 w-14 shrink-0 object-contain"
										/>
										<span class="truncate text-xs font-extrabold text-white">{row.car.name}</span>
									</div>
									<span class="text-xs font-black text-[#ffd34d] tabular-nums">{row.speed}</span>
								</div>
							{/each}
						</div>
					{:else if activeSubSheet === 'rules'}
						<!-- Rules ONLY (No Road Speeds) -->
						<div class="space-y-3 text-xs leading-relaxed text-white/80">
							<div class="rounded-2xl border border-white/10 bg-[#1c1740] p-3">
								<p class="font-extrabold text-[#ffd34d]">Dynamic Odds</p>
								<p class="mt-1">
									Each car's odds update in real time based on the total diamond pool vs the diamonds placed on that car. Winning payout equals your winning-car bet multiplied by that car's final dynamic odds.
								</p>
							</div>

							<div class="rounded-2xl border border-white/10 bg-[#1c1740] p-3">
								<p class="font-extrabold text-[#ffd34d]">Random 3-Segment Track</p>
								<p class="mt-1">
									Every round builds 3 random road segments with unpredictable lengths. Only 1 random segment is shown while betting; all 3 reveal when the race starts.
								</p>
							</div>

							<div class="rounded-2xl border border-white/10 bg-[#1c1740] p-3">
								<p class="font-extrabold text-[#ffd34d]">Betting & Multiple Cars</p>
								<p class="mt-1">
									Use <span class="font-bold text-white">- / +</span> to adjust bet size from your available diamonds. Selecting multiple cars splits the staged amount evenly across them, and tapping <span class="font-bold text-white">BET</span> places it instantly. You can keep adding bets during the round.
								</p>
							</div>
						</div>
					{:else}
						<!-- Previous 20 Games Results (Non-clickable avatar/username, Pure Winner + Bet/Win) -->
						{#if historyLoading}
							<div class="flex h-40 items-center justify-center">
								<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
							</div>
						{:else if historyError}
							<p class="py-10 text-center text-xs font-semibold text-rose-300">{historyError}</p>
						{:else if historyRounds.length === 0}
							<p class="py-10 text-center text-xs text-white/60">No completed races yet.</p>
						{:else}
							<div class="mb-3 flex gap-1.5 overflow-x-auto pb-1">
								{#each historyRounds as hr (hr.roundId)}
									{@const active = activeHistoryRound?.roundId === hr.roundId}
									<button
										type="button"
										onclick={() => {
											tapHaptic(ImpactStyle.Light);
											selectedHistoryRoundId = hr.roundId;
										}}
										class="flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-extrabold transition {active
											? 'border-[#ffd34d] bg-amber-400/20 text-[#ffd34d]'
											: 'border-white/12 bg-[#1c1740] text-white/65'}"
									>
										<span>#{hr.roundNumber}</span>
									</button>
								{/each}
							</div>

							{#if activeHistoryRound}
								{@const winCar = RACE_CAR_MAP[activeHistoryRound.winnerCarId]}
								<div class="mb-3 flex items-center justify-between rounded-2xl border border-white/12 bg-[#1c1740] p-2.5">
									<div class="flex min-w-0 items-center gap-2.5">
										<img
											src={winCar.sideImageUrl}
											alt={activeHistoryRound.winnerCarName}
											draggable="false"
											class="h-10 w-16 shrink-0 object-contain"
										/>
										<div class="min-w-0">
											<p class="truncate text-xs font-black text-white">
												{activeHistoryRound.winnerCarName} ({formatRaceOdds(activeHistoryRound.winnerOdds)}x)
											</p>
											<p class="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-white/75">
												<Users class="h-3 w-3" />
												<span>{activeHistoryRound.participantsCount}</span>
												<span class="mx-1 opacity-40">•</span>
												<Gem class="h-3 w-3 text-[#ffd34d]" />
												<span>{formatRaceDiamonds(activeHistoryRound.totalPool)}</span>
											</p>
										</div>
									</div>
								</div>

								<div class="space-y-1.5">
									{#each activeHistoryRound.results as row, idx (`${activeHistoryRound.roundId}_${idx}`)}
										<div
											class="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#1c1740]/75 px-2.5 py-2"
										>
											<div class="flex min-w-0 items-center gap-2">
												<div class="h-8 w-8 shrink-0 overflow-hidden rounded-full border border-white/20 bg-[#251f52]">
													{#if row.avatarUrl}
														<img
															src={row.avatarUrl}
															alt=""
															draggable="false"
															class="h-full w-full object-cover"
														/>
													{:else}
														<div class="flex h-full w-full items-center justify-center">
															<UserRound class="h-4 w-4 text-white/65" />
														</div>
													{/if}
												</div>
												<div class="min-w-0">
													<p class="truncate text-xs font-extrabold text-white">{row.username}</p>
													<span class="text-[9px] font-bold text-white/55">Lv.{row.richLevel}</span>
												</div>
											</div>

											<div class="flex shrink-0 items-center gap-3 text-right text-[10px] tabular-nums">
												<div>
													<p class="text-[8px] font-semibold text-white/50 uppercase">Bet</p>
													<p class="font-bold text-white">{formatRaceDiamonds(row.betAmount)}</p>
												</div>
												<div class="min-w-[46px]">
													<p class="text-[8px] font-semibold text-white/50 uppercase">Win</p>
													<p class="font-black text-[#ffd34d]">{formatRaceDiamonds(row.winAmount)}</p>
												</div>
											</div>
										</div>
									{/each}
								</div>
							{/if}
						{/if}
					{/if}
				</div>
			</div>
		</div>
	{/if}
{/if}

<style>
	.vibe-sheet-up {
		animation: vibe-slide-up 0.24s cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	@keyframes vibe-slide-up {
		from {
			opacity: 0;
			transform: translateY(36px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.host-avatar-feather {
		-webkit-mask-image: radial-gradient(ellipse 64% 72% at 50% 46%, #000 54%, transparent 98%);
		mask-image: radial-gradient(ellipse 64% 72% at 50% 46%, #000 54%, transparent 98%);
	}

	.race-chevron {
		clip-path: polygon(0% 0%, 91% 0%, 100% 50%, 91% 100%, 0% 100%, 9% 50%);
	}

	.race-curb {
		background: repeating-linear-gradient(
			90deg,
			#ef4444 0px,
			#ef4444 16px,
			#ffffff 16px,
			#ffffff 32px
		);
	}

	.race-checkers {
		background-image:
			linear-gradient(45deg, #111 25%, transparent 25%),
			linear-gradient(-45deg, #111 25%, transparent 25%),
			linear-gradient(45deg, transparent 75%, #111 75%),
			linear-gradient(-45deg, transparent 75%, #111 75%);
		background-size: 12px 12px;
		background-position:
			0 0,
			0 6px,
			6px -6px,
			-6px 0;
		background-color: #ffffff;
	}
</style>
