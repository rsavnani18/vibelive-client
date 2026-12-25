<script lang="ts">
	import { untrack } from 'svelte';
	import {
		RACE_CAR_MAP,
		RACE_MAX_BET,
		RACE_MIN_BET,
		RACE_RESULT_SOUND_URL,
		RACE_ROADS,
		RACE_ROAD_MAP,
		RACE_UI_ASSETS,
		computeCarRaceWinningPayout,
		computeDefaultBetAmount,
		computeRaceBetSlabs,
		connectCarRaceWS,
		fetchCarRaceHistory,
		fetchCarRaceMyHistory,
		fetchCarRaceState,
		fetchDailyWagerLeaderboard,
		formatRaceDiamonds,
		formatRaceHistoryTime,
		formatRaceOdds,
		getSpeedRankForRoad,
		placeCarRaceBet,
		splitTotalBetAcrossCars,
		type CarRaceHistoryRound,
		type CarRaceMyHistoryEntry,
		type CarRacePublicState,
		type DailyWagerLeaderboardEntry,
		type RaceCarId,
		type RacePhase,
		type RaceRoadId
	} from '#lib/carRace';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import {
		ChevronLeft,
		ChevronRight,
		Clock,
		Gem,
		HelpCircle,
		Loader2,
		Minus,
		Plus,
		Trophy,
		UserRound,
		Users,
		X
	} from '@lucide/svelte';

	type SubSheetKind = 'speed' | 'rules' | 'history' | 'leaderboard' | null;
	type HistoryTab = 'all' | 'mine';

	const LAST_BET_STORAGE_KEY = 'viberace_last_bet_amt';
	const LANE_HEIGHT_PX = 48;
	const TRACK_HEIGHT_PX = LANE_HEIGHT_PX * 3;
	const CAR_LEN_PX = 68;

	function phaseRank(phase: RacePhase): number {
		if (phase === 'betting') return 0;
		if (phase === 'racing') return 1;
		return 2;
	}

	let {
		open = $bindable(false),
		roomId = '',
		onToast
	}: {
		open?: boolean;
		roomId?: string;
		onToast: (msg: string) => void;
	} = $props();

	function readSavedBetAmount(): number {
		if (typeof sessionStorage === 'undefined') return 0;
		const raw = sessionStorage.getItem(LAST_BET_STORAGE_KEY);
		const parsed = raw ? parseInt(raw, 10) : NaN;
		return Number.isFinite(parsed) && parsed >= RACE_MIN_BET ? parsed : 0;
	}

	function saveBetAmount(amount: number) {
		if (typeof sessionStorage === 'undefined' || amount < RACE_MIN_BET) return;
		sessionStorage.setItem(LAST_BET_STORAGE_KEY, String(Math.floor(amount)));
	}

	let raceState = $state<CarRacePublicState | null>(null);
	let walletBalance = $state(0);
	let myBets = $state<Record<string, number>>({});
	let serverWinByRound = $state<Record<string, number>>({});
	let visualResultRoundId = $state('');
	let isLoading = $state(false);
	let loadError = $state('');

	let selectedCarIds = $state<RaceCarId[]>([]);
	let selectedBetAmount = $state(readSavedBetAmount());
	let isBetConfirmOpen = $state(false);
	let isPlacingBet = $state(false);

	let activeSubSheet = $state<SubSheetKind>(null);
	let speedRankRoadId = $state<RaceRoadId>('highway');

	// History & My History state
	let historyTab = $state<HistoryTab>('all');
	let historyRounds = $state<CarRaceHistoryRound[]>([]);
	let historyLoading = $state(false);
	let historyError = $state('');
	let selectedHistoryRoundId = $state('');

	let myHistoryRows = $state<CarRaceMyHistoryEntry[]>([]);
	let myHistoryLoading = $state(false);
	let myHistoryError = $state('');

	// Daily Bet Wager Leaderboard state (Left Trophy button)
	let dailyRankDateKey = $state('');
	let dailyRankEntries = $state<DailyWagerLeaderboardEntry[]>([]);
	let dailyRankMe = $state<DailyWagerLeaderboardEntry | null>(null);
	let dailyRankLoading = $state(false);
	let dailyRankError = $state('');

	let bettingRemSec = $state(0);
	let resultRemSec = $state(0);
	// Pure CSS traffic light: 0=Red, 1=Yellow, 2=Green, -1=Hidden
	let activeLightIndex = $state(-1);

	// Direct DOM refs for pure CSS GPU transitions (zero GSAP, zero rAF)
	let raceTrackEl = $state<HTMLDivElement | null>(null);
	let carEls = $state<(HTMLDivElement | null)[]>([null, null, null]);

	// Non-reactive internal sync & audio guards
	let serverOffsetMs = 0;
	let hasGoServerOffset = false;
	let lastRoundId = '';
	let sawBettingForRoundId = '';
	let syncedResultRoundId = '';
	let playedResultSoundRoundId = '';
	let fallbackSyncKey = '';
	let preloadedAssets = false;
	let resultAudio: HTMLAudioElement | null = null;
	let audioUnlocked = false;

	let slabs = $derived(computeRaceBetSlabs(walletBalance));
	let maxAllowedBet = $derived(Math.min(RACE_MAX_BET, Math.max(0, Math.floor(walletBalance))));

	let stagedTotal = $derived.by(() => {
		if (selectedCarIds.length === 0 || maxAllowedBet < RACE_MIN_BET) return 0;
		const base =
			selectedBetAmount >= RACE_MIN_BET
				? selectedBetAmount
				: computeDefaultBetAmount(walletBalance, readSavedBetAmount());
		return Math.min(maxAllowedBet, Math.max(RACE_MIN_BET, Math.floor(base)));
	});

	let stagedSplit = $derived(splitTotalBetAcrossCars(stagedTotal, selectedCarIds));

	let revealedRoadSpec = $derived(
		raceState ? RACE_ROAD_MAP[raceState.revealedRoad] ?? RACE_ROAD_MAP.highway : null
	);
	let speedRankList = $derived(getSpeedRankForRoad(speedRankRoadId));
	let speedRankRoadSpec = $derived(RACE_ROAD_MAP[speedRankRoadId] ?? RACE_ROAD_MAP.highway);

	let myRoundTotalBet = $derived(
		Object.values(myBets).reduce((sum, val) => sum + (Number(val) || 0), 0)
	);

	let isShowingResult = $derived(
		Boolean(
			raceState &&
				(raceState.phase === 'result' ||
					(raceState.phase === 'racing' &&
						visualResultRoundId === raceState.roundId &&
						Boolean(raceState.winnerCarId)))
		)
	);

	let myRoundWinAmount = $derived.by(() => {
		if (!raceState || !isShowingResult || !raceState.winnerCarId) return 0;
		const exact = serverWinByRound[raceState.roundId];
		if (typeof exact === 'number' && exact >= 0) return exact;
		const winBet = Number(myBets[raceState.winnerCarId] ?? 0);
		if (winBet <= 0) return 0;
		const winCar = raceState.cars.find((c) => c.carId === raceState?.winnerCarId);
		if (winCar && winCar.pool > 0 && raceState.totalPool > 0) {
			return computeCarRaceWinningPayout(winBet, raceState.totalPool, winCar.pool);
		}
		const odds = Number(raceState.winnerOdds ?? 0);
		if (odds <= 0) return 0;
		return Math.floor(winBet * odds);
	});

	let activeHistoryRound = $derived(
		selectedHistoryRoundId
			? historyRounds.find((r) => r.roundId === selectedHistoryRoundId) ?? null
			: null
	);

	let activeRacingRoundId = $derived(
		open &&
		raceState?.phase === 'racing' &&
		visualResultRoundId !== raceState.roundId &&
		raceState.segments &&
		raceState.segments.length >= 3 &&
		raceState.tracks
			? raceState.roundId
			: ''
	);

	function ensureResultAudio(): HTMLAudioElement | null {
		if (typeof Audio === 'undefined') return null;
		if (!resultAudio) {
			resultAudio = new Audio(RACE_RESULT_SOUND_URL);
			resultAudio.preload = 'auto';
			resultAudio.loop = false;
		}
		return resultAudio;
	}

	function unlockAudioOnce() {
		if (audioUnlocked) return;
		const audio = ensureResultAudio();
		if (!audio) return;
		audioUnlocked = true;
		audio.muted = true;
		void audio
			.play()
			.then(() => {
				audio.pause();
				audio.currentTime = 0;
				audio.muted = false;
			})
			.catch(() => {
				audio.muted = false;
				audioUnlocked = false;
			});
	}

	function playResultSoundOnce(roundId: string) {
		if (!open || !roundId || playedResultSoundRoundId === roundId) return;
		playedResultSoundRoundId = roundId;
		const audio = ensureResultAudio();
		if (!audio) return;
		audio.loop = false;
		audio.muted = false;
		audio.pause();
		audio.currentTime = 0;
		void audio.play().catch(() => {});
	}

	function stopResultAudio() {
		if (!resultAudio) return;
		resultAudio.pause();
		resultAudio.currentTime = 0;
	}

	function preloadGameAssets() {
		ensureResultAudio();
		if (preloadedAssets || typeof Image === 'undefined') return;
		preloadedAssets = true;
		const urls = [
			RACE_UI_ASSETS.logoUrl,
			RACE_UI_ASSETS.topBannerUrl,
			RACE_UI_ASSETS.winnerPodiumUrl,
			...RACE_ROADS.map((r) => r.textureUrl)
		];
		for (const url of urls) {
			const img = new Image();
			img.src = url;
		}
	}

	function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		unlockAudioOnce();
		void Haptics.impact({ style }).catch(() => {});
	}

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {});
	}

	export function handleBackPress(): boolean {
		if (!open) return false;
		tapHaptic(ImpactStyle.Light);
		if (isBetConfirmOpen) {
			if (!isPlacingBet) isBetConfirmOpen = false;
			return true;
		}
		if (activeSubSheet === 'history' && selectedHistoryRoundId) {
			selectedHistoryRoundId = '';
			return true;
		}
		if (activeSubSheet !== null) {
			activeSubSheet = null;
			return true;
		}
		open = false;
		return true;
	}

	function closeMainSheet() {
		if (activeSubSheet !== null || isBetConfirmOpen) return;
		tapHaptic(ImpactStyle.Light);
		open = false;
	}

	function handleSubSheetBack() {
		tapHaptic(ImpactStyle.Light);
		if (activeSubSheet === 'history' && selectedHistoryRoundId) {
			selectedHistoryRoundId = '';
			return;
		}
		activeSubSheet = null;
	}

	function closeSubSheet() {
		tapHaptic(ImpactStyle.Light);
		selectedHistoryRoundId = '';
		activeSubSheet = null;
	}

	function refreshCountdowns(cur: CarRacePublicState | null) {
		if (!cur) return;
		const now = Date.now() + serverOffsetMs;
		if (cur.phase === 'betting') {
			const nextSec = Math.max(0, Math.ceil((cur.bettingEndMs - now) / 1000));
			if (nextSec !== bettingRemSec) bettingRemSec = nextSec;
		} else if (cur.phase === 'result' && cur.resultEndAtMs) {
			const nextSec = Math.max(0, Math.ceil((cur.resultEndAtMs - now) / 1000));
			if (nextSec !== resultRemSec) resultRemSec = nextSec;
		}
	}

	function fallbackResyncOnce(key: string) {
		if (fallbackSyncKey === key || !open) return;
		fallbackSyncKey = key;
		void fetchCarRaceState()
			.then((res) => {
				if (!open) return;
				if (!isPlacingBet) {
					walletBalance = res.walletBalance;
					myBets = res.myBets;
				}
				applyIncomingState(res.state, res.estimatedOffsetMs);
			})
			.catch(() => {});
	}

	function applyIncomingState(
		next: CarRacePublicState,
		goEstimatedOffsetMs?: number,
		forceAccept = false
	) {
		if (typeof goEstimatedOffsetMs === 'number' && Number.isFinite(goEstimatedOffsetMs)) {
			serverOffsetMs = hasGoServerOffset
				? Math.round(serverOffsetMs * 0.4 + goEstimatedOffsetMs * 0.6)
				: goEstimatedOffsetMs;
			hasGoServerOffset = true;
		}

		const cur = raceState;
		if (!forceAccept && cur) {
			if (next.roundNumber > 0 && cur.roundNumber > 0 && next.roundNumber < cur.roundNumber) {
				return;
			}
			if (next.roundId === cur.roundId) {
				if (phaseRank(next.phase) < phaseRank(cur.phase)) {
					return;
				}
				if (
					next.phase === cur.phase &&
					next.updatedAtMs > 0 &&
					cur.updatedAtMs > 0 &&
					next.updatedAtMs < cur.updatedAtMs
				) {
					return;
				}
			}
		}

		const prevPhase = cur?.phase;
		const roundChanged = Boolean(lastRoundId && next.roundId !== lastRoundId);

		if (roundChanged) {
			myBets = {};
			selectedCarIds = [];
			isBetConfirmOpen = false;
			syncedResultRoundId = '';
			visualResultRoundId = '';
			fallbackSyncKey = '';
		}

		if (next.phase === 'betting') {
			sawBettingForRoundId = next.roundId;
		}

		lastRoundId = next.roundId;
		raceState = next;
		refreshCountdowns(next);

		if (next.phase !== 'betting') {
			selectedCarIds = [];
			isBetConfirmOpen = false;
		}

		if (next.phase === 'result') {
			visualResultRoundId = next.roundId;
			playResultSoundOnce(next.roundId);

			if (prevPhase !== 'result' && syncedResultRoundId !== next.roundId) {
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
	}

	async function loadInitialRace() {
		isLoading = true;
		loadError = '';
		try {
			const res = await fetchCarRaceState();
			walletBalance = res.walletBalance;
			myBets = res.myBets;
			applyIncomingState(res.state, res.estimatedOffsetMs, true);
		} catch (err: unknown) {
			loadError = err instanceof Error ? err.message : 'Unable to load Vibe Race.';
		} finally {
			isLoading = false;
		}
	}

	async function loadAllHistory() {
		historyLoading = true;
		historyError = '';
		try {
			historyRounds = await fetchCarRaceHistory();
		} catch (err: unknown) {
			historyError = err instanceof Error ? err.message : 'Unable to load history.';
		} finally {
			historyLoading = false;
		}
	}

	async function loadMyHistory() {
		myHistoryLoading = true;
		myHistoryError = '';
		try {
			myHistoryRows = await fetchCarRaceMyHistory();
		} catch (err: unknown) {
			myHistoryError = err instanceof Error ? err.message : 'Unable to load your history.';
		} finally {
			myHistoryLoading = false;
		}
	}

	async function openHistorySheet() {
		tapHaptic(ImpactStyle.Light);
		selectedHistoryRoundId = '';
		historyTab = 'all';
		activeSubSheet = 'history';
		void loadAllHistory();
	}

	function switchHistoryTab(tab: HistoryTab) {
		if (historyTab === tab) return;
		tapHaptic(ImpactStyle.Light);
		selectedHistoryRoundId = '';
		historyTab = tab;
		if (tab === 'all') {
			void loadAllHistory();
		} else {
			void loadMyHistory();
		}
	}

	async function openLeaderboardSheet() {
		tapHaptic(ImpactStyle.Light);
		activeSubSheet = 'leaderboard';
		dailyRankLoading = true;
		dailyRankError = '';
		try {
			const res = await fetchDailyWagerLeaderboard(50);
			dailyRankDateKey = res.dateKey;
			dailyRankEntries = res.entries;
			dailyRankMe = res.me;
		} catch (err: unknown) {
			dailyRankError = err instanceof Error ? err.message : 'Unable to load daily ranking.';
		} finally {
			dailyRankLoading = false;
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
		if (walletBalance < RACE_MIN_BET) {
			notifyHaptic(NotificationType.Warning);
			onToast('Minimum bet is 100 diamonds.');
			return;
		}
		tapHaptic(ImpactStyle.Light);
		if (selectedCarIds.includes(carId)) {
			selectedCarIds = selectedCarIds.filter((id) => id !== carId);
		} else {
			const wasEmpty = selectedCarIds.length === 0;
			selectedCarIds = [...selectedCarIds, carId];
			if (wasEmpty || selectedBetAmount < RACE_MIN_BET || selectedBetAmount > maxAllowedBet) {
				selectedBetAmount = computeDefaultBetAmount(walletBalance, selectedBetAmount);
			}
		}
	}

	function stepBetAmount(delta: number) {
		if (!raceState || raceState.phase !== 'betting' || isPlacingBet) return;
		if (slabs.length === 0 || maxAllowedBet < RACE_MIN_BET) {
			onToast('Minimum bet is 100 diamonds.');
			return;
		}
		if (selectedCarIds.length === 0) {
			onToast('Tap a car first to select.');
			return;
		}

		const cur = stagedTotal;
		let nextAmt = cur;
		if (delta < 0) {
			const lower = [...slabs].reverse().find((s) => s < cur);
			nextAmt = lower ?? RACE_MIN_BET;
		} else {
			const higher = slabs.find((s) => s > cur);
			nextAmt = higher ?? maxAllowedBet;
		}

		if (nextAmt !== cur) {
			tapHaptic(ImpactStyle.Light);
			selectedBetAmount = nextAmt;
			saveBetAmount(nextAmt);
		}
	}

	function openBetConfirmPopup() {
		if (!raceState || raceState.phase !== 'betting' || isPlacingBet) return;
		if (selectedCarIds.length === 0) {
			onToast('Select a car to place a bet.');
			return;
		}
		if (stagedTotal < RACE_MIN_BET) {
			onToast('Minimum bet is 100 diamonds.');
			return;
		}
		if (stagedTotal > RACE_MAX_BET) {
			onToast('Maximum bet is 5,00,00,000 diamonds.');
			return;
		}
		if (walletBalance < stagedTotal) {
			notifyHaptic(NotificationType.Error);
			onToast('Insufficient diamonds balance.');
			return;
		}
		tapHaptic(ImpactStyle.Light);
		isBetConfirmOpen = true;
	}

	async function handleConfirmBet() {
		if (!raceState || raceState.phase !== 'betting' || isPlacingBet) return;
		if (selectedCarIds.length === 0 || stagedTotal < RACE_MIN_BET) {
			isBetConfirmOpen = false;
			return;
		}
		if (walletBalance < stagedTotal) {
			isBetConfirmOpen = false;
			notifyHaptic(NotificationType.Error);
			onToast('Insufficient diamonds balance.');
			return;
		}

		const roundId = raceState.roundId;
		const betTotal = stagedTotal;
		const betSplit: Record<string, number> = { ...stagedSplit };
		const prevWallet = walletBalance;
		const prevMyBets: Record<string, number> = { ...myBets };
		const prevState = raceState;
		const hadPrevBet = myRoundTotalBet > 0;

		isPlacingBet = true;
		tapHaptic(ImpactStyle.Medium);

		// Instant optimistic diamond deduction (auto-refunded in UI if API rejects)
		walletBalance = Math.max(0, prevWallet - betTotal);
		const optimisticMyBets: Record<string, number> = { ...prevMyBets };
		for (const [cid, amt] of Object.entries(betSplit)) {
			optimisticMyBets[cid] = (Number(optimisticMyBets[cid] ?? 0) || 0) + amt;
		}
		myBets = optimisticMyBets;

		const nextTotalPool = prevState.totalPool + betTotal;
		raceState = {
			...prevState,
			participantsCount: hadPrevBet
				? prevState.participantsCount
				: prevState.participantsCount + 1,
			totalPool: nextTotalPool,
			cars: prevState.cars.map((car) => {
				const nextPool = car.pool + (betSplit[car.carId] ?? 0);
				const losingPool = Math.max(0, nextTotalPool - nextPool);
				const rawOdds =
					nextPool > 0 ? 1 + (losingPool * 0.92) / nextPool : car.standardOdds;
				const clampedOdds = Math.round(Math.min(15, Math.max(1.01, rawOdds)) * 100) / 100;
				return {
					...car,
					pool: nextPool,
					dynamicOdds: clampedOdds
				};
			})
		};
		selectedCarIds = [];
		isBetConfirmOpen = false;
		saveBetAmount(betTotal);

		try {
			const res = await placeCarRaceBet(roundId, betSplit, roomId);
			walletBalance = res.walletBalance;
			myBets = res.myBets;
			if (res.state) {
				applyIncomingState(res.state, res.estimatedOffsetMs, true);
			}
			if (typeof window !== 'undefined') {
				window.dispatchEvent(
					new CustomEvent('vibelive:wallet-updated', {
						detail: { walletBalance: res.walletBalance }
					})
				);
			}
			notifyHaptic(NotificationType.Success);
			onToast(`Bet placed: ${formatRaceDiamonds(res.totalBet)} diamonds`);
		} catch (err: unknown) {
			walletBalance = prevWallet;
			myBets = prevMyBets;
			if (raceState?.roundId === roundId) {
				raceState = prevState;
			}
			notifyHaptic(NotificationType.Error);
			onToast(err instanceof Error ? err.message : 'Could not place bet.');
		} finally {
			isPlacingBet = false;
		}
	}

	// Main lifecycle when Vibe Race sheet opens/closes (Live WebSocket, zero RTDB polling)
	$effect(() => {
		if (!open) {
			activeSubSheet = null;
			selectedHistoryRoundId = '';
			isBetConfirmOpen = false;
			selectedCarIds = [];
			activeLightIndex = -1;
			visualResultRoundId = '';
			fallbackSyncKey = '';
			stopResultAudio();
			return;
		}

		let cancelled = false;
		preloadGameAssets();
		void loadInitialRace();

		const disconnectWS = connectCarRaceWS({
			onState: (state, estimatedOffsetMs, wsMyBets) => {
				if (cancelled) return;
				if (wsMyBets && !isPlacingBet) {
					myBets = wsMyBets;
				}
				applyIncomingState(state, estimatedOffsetMs);
			},
			onPayout: (ev) => {
				if (cancelled) return;
				if (ev.roundId) {
					serverWinByRound = { ...serverWinByRound, [ev.roundId]: ev.winAmount };
				}
				walletBalance = ev.walletBalance;
				if (typeof window !== 'undefined') {
					window.dispatchEvent(
						new CustomEvent('vibelive:wallet-updated', {
							detail: { walletBalance: ev.walletBalance }
						})
					);
				}
				if (ev.winAmount > 0) {
					notifyHaptic(NotificationType.Success);
				}
			}
		});

		const clockTimer = setInterval(() => {
			if (cancelled) return;
			const cur = raceState;
			if (!cur) return;

			const now = Date.now() + serverOffsetMs;

			if (cur.phase === 'betting') {
				const nextSec = Math.max(0, Math.ceil((cur.bettingEndMs - now) / 1000));
				if (nextSec !== bettingRemSec) bettingRemSec = nextSec;
				if (cur.bettingEndMs > 0 && now >= cur.bettingEndMs + 2500) {
					fallbackResyncOnce(`${cur.roundId}_bet_end`);
				}
			} else if (cur.phase === 'racing') {
				if (visualResultRoundId === cur.roundId && cur.raceEndAtMs) {
					const estResultEnd = cur.resultEndAtMs ?? cur.raceEndAtMs + 6000;
					const nextSec = Math.max(0, Math.ceil((estResultEnd - now) / 1000));
					if (nextSec !== resultRemSec) resultRemSec = nextSec;
				}
				if (cur.raceEndAtMs && now >= cur.raceEndAtMs + 2500) {
					fallbackResyncOnce(`${cur.roundId}_race_end`);
				}
			} else if (cur.phase === 'result' && cur.resultEndAtMs) {
				const nextSec = Math.max(0, Math.ceil((cur.resultEndAtMs - now) / 1000));
				if (nextSec !== resultRemSec) resultRemSec = nextSec;
				if (now >= cur.resultEndAtMs + 2500) {
					fallbackResyncOnce(`${cur.roundId}_result_end`);
				}
			}
		}, 150);

		return () => {
			cancelled = true;
			disconnectWS();
			clearInterval(clockTimer);
		};
	});

	// PURE CSS GPU ENGINE (Instant Winner Podium the exact millisecond #1 car crosses finish line)
	$effect(() => {
		const roundId = activeRacingRoundId;
		if (!roundId) {
			activeLightIndex = -1;
			return;
		}

		const trackEl = raceTrackEl;
		const els = [carEls[0], carEls[1], carEls[2]];
		if (!trackEl || !els[0]) return;

		const active = untrack(() => raceState);
		if (!active || !active.segments || active.segments.length < 3 || !active.tracks) {
			return;
		}

		const segments = active.segments;
		const tracks = active.tracks;
		const cars = active.cars;
		const serverStartAtMs = active.raceStartAtMs ?? 0;
		const rawWinDurationMs = active.winnerDurationMs ?? 8500;
		const serverEndAtMs = active.raceEndAtMs ?? serverStartAtMs + rawWinDurationMs;

		const trackWidth = trackEl.clientWidth || trackEl.offsetWidth || 300;
		const travelPx = Math.max(40, trackWidth - CAR_LEN_PX);
		const x1 = (segments[0].pct / 100) * travelPx;
		const x2 = ((segments[0].pct + segments[1].pct) / 100) * travelPx;
		const x3 = travelPx;

		const timeouts: ReturnType<typeof setTimeout>[] = [];
		const schedule = (fn: () => void, ms: number) => {
			timeouts.push(setTimeout(fn, Math.max(0, Math.round(ms))));
		};
		const clearAllTimeouts = () => {
			for (const t of timeouts) clearTimeout(t);
			timeouts.length = 0;
		};

		const snapCar = (el: HTMLDivElement | null, xPx: number) => {
			if (!el) return;
			el.style.transition = 'none';
			el.style.transform = `translate3d(${xPx.toFixed(2)}px, 0, 0)`;
		};

		const moveCarLinear = (el: HTMLDivElement | null, targetPx: number, durMs: number) => {
			if (!el) return;
			const sec = Math.max(0.05, durMs / 1000);
			el.style.transition = `transform ${sec.toFixed(3)}s linear`;
			el.style.transform = `translate3d(${targetPx.toFixed(2)}px, 0, 0)`;
		};

		const freezeAllCarsAtCurrentPosition = () => {
			for (const el of els) {
				if (!el) continue;
				const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform);
				const curX = Number.isFinite(matrix.m41) ? matrix.m41 : 0;
				el.style.transition = 'none';
				el.style.transform = `translate3d(${curX.toFixed(2)}px, 0, 0)`;
			}
		};

		let finished = false;
		const finishRaceNow = () => {
			if (finished) return;
			finished = true;
			clearAllTimeouts();
			freezeAllCarsAtCurrentPosition();
			resultRemSec = 6;
			visualResultRoundId = roundId;
			playResultSoundOnce(roundId);
		};

		const initNow = Date.now() + serverOffsetMs;
		const isLiveLaunch = sawBettingForRoundId === roundId;
		const serverRemToLaunch = serverStartAtMs - initNow;

		if (isLiveLaunch || serverRemToLaunch > 0) {
			for (const el of els) snapCar(el, 0);

			let lightsMs = Math.min(2600, Math.max(1200, serverRemToLaunch));
			let visualWinMs = rawWinDurationMs;

			if (serverRemToLaunch < 1200) {
				lightsMs = 1200;
				const availRunMs = serverEndAtMs - (initNow + lightsMs);
				visualWinMs = Math.max(4500, Math.min(rawWinDurationMs, availRunMs));
			}

			const stepLightMs = lightsMs / 3;
			const timeScale = rawWinDurationMs > 0 ? visualWinMs / rawWinDurationMs : 1;

			activeLightIndex = 0; // Red
			schedule(() => {
				activeLightIndex = 1; // Yellow
			}, stepLightMs);
			schedule(() => {
				activeLightIndex = 2; // Green
			}, stepLightMs * 2);

			schedule(() => {
				activeLightIndex = -1;
				void trackEl.offsetWidth;

				cars.forEach((car, idx) => {
					const el = els[idx];
					const tr = tracks[car.carId];
					if (!el || !tr) return;

					const s1Ms = Math.max(60, tr.s1Ms * timeScale);
					const s2Ms = Math.max(s1Ms + 60, tr.s2Ms * timeScale);
					const finMs = Math.max(s2Ms + 60, tr.finishMs * timeScale);

					moveCarLinear(el, x1, s1Ms);
					if (s1Ms < visualWinMs) {
						schedule(() => moveCarLinear(el, x2, s2Ms - s1Ms), s1Ms);
					}
					if (s2Ms < visualWinMs) {
						schedule(() => moveCarLinear(el, x3, finMs - s2Ms), s2Ms);
					}
				});

				schedule(finishRaceNow, visualWinMs);
			}, lightsMs);
		} else {
			activeLightIndex = -1;
			const elapsedMs = Math.max(0, Math.min(initNow - serverStartAtMs, rawWinDurationMs));
			const remWinMs = Math.max(0, rawWinDurationMs - elapsedMs);

			cars.forEach((car, idx) => {
				const el = els[idx];
				const tr = tracks[car.carId];
				if (!el || !tr) return;

				const s1 = Math.max(60, tr.s1Ms);
				const s2 = Math.max(s1 + 60, tr.s2Ms);
				const fin = Math.max(s2 + 60, tr.finishMs);

				let startX = 0;
				if (elapsedMs < s1) {
					startX = (elapsedMs / s1) * x1;
				} else if (elapsedMs < s2) {
					startX = x1 + ((elapsedMs - s1) / (s2 - s1)) * (x2 - x1);
				} else if (elapsedMs < fin) {
					startX = x2 + ((elapsedMs - s2) / (fin - s2)) * (x3 - x2);
				} else {
					startX = x3;
				}
				snapCar(el, startX);
			});

			if (remWinMs > 60) {
				void trackEl.offsetWidth;
				cars.forEach((car, idx) => {
					const el = els[idx];
					const tr = tracks[car.carId];
					if (!el || !tr) return;

					const s1 = Math.max(60, tr.s1Ms);
					const s2 = Math.max(s1 + 60, tr.s2Ms);
					const fin = Math.max(s2 + 60, tr.finishMs);

					if (elapsedMs < s1) {
						const rem1 = s1 - elapsedMs;
						moveCarLinear(el, x1, rem1);
						if (rem1 < remWinMs) {
							schedule(() => moveCarLinear(el, x2, s2 - s1), rem1);
						}
						if (s2 - elapsedMs < remWinMs) {
							schedule(() => moveCarLinear(el, x3, fin - s2), s2 - elapsedMs);
						}
					} else if (elapsedMs < s2) {
						const rem2 = s2 - elapsedMs;
						moveCarLinear(el, x2, rem2);
						if (rem2 < remWinMs) {
							schedule(() => moveCarLinear(el, x3, fin - s2), rem2);
						}
					} else if (elapsedMs < fin) {
						moveCarLinear(el, x3, fin - elapsedMs);
					}
				});

				schedule(finishRaceNow, remWinMs);
			} else {
				finishRaceNow();
			}
		}

		return () => {
			clearAllTimeouts();
			activeLightIndex = -1;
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

	<!-- Main Vibe Race Portrait Bottom Sheet -->
	<div
		class="pointer-events-none fixed inset-x-0 bottom-0 z-[76] flex justify-center select-none"
		role="dialog"
		aria-modal="true"
		aria-label="Vibe Race"
		tabindex="-1"
		onpointerdown={unlockAudioOnce}
	>
		<div
			class="vibe-sheet-up pointer-events-auto relative w-full max-w-[480px] overflow-visible rounded-t-[26px] border-t-2 border-amber-300/60 bg-gradient-to-b from-[#331066] via-[#1c0c42] to-[#12082b] px-3 pt-9 pb-[max(0.9rem,env(safe-area-inset-bottom))] text-white shadow-[0_-18px_50px_rgba(0,0,0,0.8)]"
		>
			<!-- Floating Above Sheet (Left): Daily Bet Leaderboard Trophy Button -->
			<div class="absolute -top-11 left-3 z-20 flex items-center gap-1.5">
				<button
					type="button"
					onclick={openLeaderboardSheet}
					aria-label="Daily Bet Ranking"
					class="flex h-9 w-9 items-center justify-center rounded-full border-2 border-amber-200/85 bg-gradient-to-b from-amber-300 to-amber-500 text-[#2b0b18] shadow-[0_6px_14px_rgba(0,0,0,0.55)] transition active:scale-90"
				>
					<Trophy class="h-4 w-4" strokeWidth={2.6} />
				</button>
			</div>

			<!-- Centered 3D VibeRace Logo Overlapping Top Edge -->
			<div class="pointer-events-none absolute -top-7 left-1/2 z-20 -translate-x-1/2">
				<img
					src={RACE_UI_ASSETS.logoUrl}
					alt="Vibe Race"
					draggable="false"
					class="h-14 w-auto object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.65)]"
				/>
			</div>

			<!-- Floating Above Sheet (Right): History & Rules Circular Buttons -->
			<div class="absolute -top-11 right-3 z-20 flex items-center gap-2">
				<button
					type="button"
					onclick={openHistorySheet}
					aria-label="Previous Results"
					class="flex h-9 w-9 items-center justify-center rounded-full border-2 border-amber-200/85 bg-gradient-to-b from-amber-300 to-amber-500 text-[#2b0b18] shadow-[0_6px_14px_rgba(0,0,0,0.55)] transition active:scale-90"
				>
					<Clock class="h-4 w-4" strokeWidth={2.6} />
				</button>

				<button
					type="button"
					onclick={openRulesSheet}
					aria-label="Game Rules"
					class="flex h-9 w-9 items-center justify-center rounded-full border-2 border-amber-200/85 bg-gradient-to-b from-amber-300 to-amber-500 text-[#2b0b18] shadow-[0_6px_14px_rgba(0,0,0,0.55)] transition active:scale-90"
				>
					<HelpCircle class="h-4 w-4" strokeWidth={2.6} />
				</button>
			</div>

			{#if isLoading && !raceState}
				<div class="flex h-[320px] flex-col items-center justify-center gap-2.5 text-white/75">
					<Loader2 class="h-7 w-7 animate-spin text-[#ffd34d]" />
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
				{#if raceState.phase === 'betting'}
					<!-- 1A. BETTING TOP STATS BAR -->
					<div class="flex items-center justify-between gap-1.5 pb-2.5">
						<div
							class="inline-flex h-8 items-center overflow-hidden rounded-lg border border-white/60 bg-black/25 text-xs font-black tabular-nums"
						>
							<span class="inline-flex h-full items-center gap-1 px-2 text-white">
								<Users class="h-3.5 w-3.5 text-amber-200" />
								{raceState.participantsCount}
							</span>
							<span class="inline-flex h-full items-center gap-1 border-x border-white/50 px-2.5 text-[#ffd34d]">
								<Gem class="h-3.5 w-3.5 text-[#ffd34d]" />
								{formatRaceDiamonds(raceState.totalPool)}
							</span>
							<span
								class="inline-flex h-full min-w-[38px] items-center justify-center px-2 text-white {bettingRemSec <=
								10
									? 'bg-rose-600'
									: ''}"
							>
								{bettingRemSec}s
							</span>
						</div>

						<!-- Available Diamonds Box -->
						<div
							class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/60 bg-black/25 px-2.5 text-xs font-black text-white tabular-nums"
						>
							<Gem class="h-3.5 w-3.5 text-[#ffd34d]" />
							<span>{formatRaceDiamonds(walletBalance)}</span>
						</div>
					</div>

					<!-- 2A. Road Tags Row (2 hidden ???, 1 revealed name — locked for entire round) -->
					<div class="grid grid-cols-3 gap-1.5 pb-1.5">
						{#each [0, 1, 2] as slotIdx (slotIdx)}
							{@const isRevealed = slotIdx === raceState.revealedSlot}
							{#if isRevealed && revealedRoadSpec}
								<button
									type="button"
									onclick={() => openSpeedSheet(revealedRoadSpec.id)}
									class="race-chevron flex h-7 items-center justify-center gap-1 bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 px-2 text-[11px] font-black text-[#471403] shadow-sm transition active:scale-95"
								>
									<span class="truncate">{revealedRoadSpec.shortName}</span>
								</button>
							{:else}
								<div
									class="race-chevron flex h-7 items-center justify-center bg-[#28165a] text-xs font-black tracking-widest text-white/45"
								>
									???
								</div>
							{/if}
						{/each}
					</div>

					<!-- 2B. Track Preview Using roads-game/*.webp + In-Code Road Name Badge -->
					<div
						class="mb-2.5 grid h-[64px] grid-cols-3 overflow-hidden rounded-xl border border-white/25 bg-[#1e1248]"
					>
						{#each [0, 1, 2] as slotIdx (slotIdx)}
							{@const isRevealed = slotIdx === raceState.revealedSlot}
							{#if isRevealed && revealedRoadSpec}
								<button
									type="button"
									onclick={() => openSpeedSheet(revealedRoadSpec.id)}
									aria-label="View speed ranking for {revealedRoadSpec.name}"
									class="group relative flex h-full w-full items-center justify-center overflow-hidden border-x border-amber-300/75 outline-none active:brightness-90"
								>
									<img
										src={revealedRoadSpec.textureUrl}
										alt={revealedRoadSpec.name}
										draggable="false"
										class="absolute inset-0 h-full w-full object-cover object-center"
									/>
									<div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-black/15"></div>
									<span
										class="road-name-badge pointer-events-none relative z-10 inline-flex items-center rounded-md border border-amber-200/80 bg-[#3a1204]/90 px-2 py-0.5 text-[11px] font-black tracking-wide text-[#ffe46b] uppercase shadow-md"
									>
										{revealedRoadSpec.name}
									</span>
								</button>
							{:else}
								<div
									class="flex h-full w-full items-center justify-center gap-2 border-r border-white/15 bg-gradient-to-b from-[#5d5963] via-[#6e6a74] to-[#56525c] text-sm font-black text-white/30 last:border-r-0"
								>
									<span>→</span>
									<span>→</span>
								</div>
							{/if}
						{/each}
					</div>

					<!-- 3. Three Car Betting Cards -->
					<div class="grid grid-cols-3 gap-2">
						{#each raceState.cars as car (car.carId)}
							{@const spec = RACE_CAR_MAP[car.carId]}
							{@const isSelected = selectedCarIds.includes(car.carId)}
							{@const stagedForCar = stagedSplit[car.carId] ?? 0}
							{@const placedForCar = Number(myBets[car.carId] ?? 0)}
							{@const cardBetValue = placedForCar + stagedForCar}
							<button
								type="button"
								onclick={() => toggleCarSelection(car.carId)}
								class="relative flex flex-col overflow-hidden rounded-2xl border-2 bg-[#1c1345] text-white transition-all outline-none active:scale-[0.97] {isSelected
									? 'border-[#ffd34d] shadow-[0_0_16px_rgba(255,211,77,0.5)]'
									: placedForCar > 0
										? 'border-emerald-400/75'
										: 'border-white/20'}"
							>
								<div class="flex w-full items-center justify-start px-1.5 pt-1.5">
									<span
										class="rounded-full bg-gradient-to-r from-sky-500 to-blue-600 px-1.5 py-[1px] text-[9px] font-black text-white tabular-nums"
									>
										{formatRaceOdds(car.dynamicOdds)}/{formatRaceOdds(car.standardOdds)}
									</span>
								</div>

								<div class="flex h-[66px] w-full items-center justify-center overflow-hidden px-1.5 py-0.5">
									<img
										src={spec.sideImageUrl}
										alt={car.name}
										draggable="false"
										class="max-h-full max-w-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.55)]"
									/>
								</div>

								<p class="truncate px-1 text-center text-[11px] leading-tight font-extrabold text-white/95">
									{car.name}
								</p>
								<div
									class="mt-0.5 mb-1.5 flex items-center justify-center gap-0.5 px-1 text-[10px] font-black text-[#ffd34d] tabular-nums"
								>
									<Gem class="h-2.5 w-2.5 shrink-0 text-[#ffd34d]" />
									<span class="truncate">{formatRaceDiamonds(car.pool)}</span>
								</div>

								<div
									class="flex h-6 w-full items-center justify-center gap-1 px-1 text-[10.5px] font-black text-white tabular-nums {isSelected
										? 'bg-gradient-to-r from-[#ff2e93] to-[#a855f7]'
										: placedForCar > 0
											? 'bg-emerald-600'
											: 'bg-sky-600/80'}"
								>
									<Gem class="h-2.5 w-2.5 shrink-0 text-[#ffd34d]" />
									<span class="truncate">{formatRaceDiamonds(cardBetValue)}</span>
								</div>
							</button>
						{/each}
					</div>

					<!-- 4. Bottom Bet Controls: - [Staged Total] + (Min 100 .. Max 5 Cr) & BET -->
					<div class="mt-3 flex items-center justify-between gap-2.5">
						<div
							class="flex h-11 flex-1 items-center justify-between overflow-hidden rounded-xl border border-amber-300/60 bg-[#140a33]"
						>
							<button
								type="button"
								onclick={() => stepBetAmount(-1)}
								disabled={isPlacingBet || stagedTotal <= RACE_MIN_BET}
								aria-label="Decrease bet"
								class="flex h-full w-11 items-center justify-center bg-gradient-to-b from-amber-300 to-amber-500 text-[#2b0a18] transition active:brightness-90 disabled:opacity-45"
							>
								<Minus class="h-4 w-4" strokeWidth={3} />
							</button>

							<div class="flex flex-1 items-center justify-center gap-1.5 px-2 text-sm font-black text-white tabular-nums">
								<Gem class="h-4 w-4 text-[#ffd34d]" />
								<span>{formatRaceDiamonds(stagedTotal)}</span>
							</div>

							<button
								type="button"
								onclick={() => stepBetAmount(1)}
								disabled={isPlacingBet || selectedCarIds.length === 0 || stagedTotal >= maxAllowedBet}
								aria-label="Increase bet"
								class="flex h-full w-11 items-center justify-center bg-gradient-to-b from-amber-300 to-amber-500 text-[#2b0a18] transition active:brightness-90 disabled:opacity-45"
							>
								<Plus class="h-4 w-4" strokeWidth={3} />
							</button>
						</div>

						<button
							type="button"
							disabled={isPlacingBet || stagedTotal < RACE_MIN_BET}
							onclick={openBetConfirmPopup}
							class="flex h-11 w-[112px] shrink-0 items-center justify-center rounded-xl border border-amber-200/80 bg-gradient-to-r from-[#ff2e93] via-[#ec4899] to-[#a855f7] text-sm font-black tracking-wider text-white uppercase shadow-[0_6px_18px_rgba(255,46,147,0.45)] transition active:scale-95 disabled:opacity-40"
						>
							{#if isPlacingBet}
								<Loader2 class="h-4 w-4 animate-spin" />
							{:else}
								BET
							{/if}
						</button>
					</div>
				{:else}
					<!-- RACING + RESULT SHARED HEADER -->
					<div class="flex items-center justify-center pb-2">
						<div
							class="inline-flex h-7 items-center overflow-hidden rounded-lg border border-white/60 bg-black/25 text-xs font-black tabular-nums"
						>
							<span class="inline-flex h-full items-center gap-1 border-r border-white/50 px-3 text-white">
								<Users class="h-3.5 w-3.5 text-amber-200" />
								{raceState.participantsCount}
							</span>
							<span class="inline-flex h-full items-center gap-1.5 px-4 text-[#ffd34d]">
								<Gem class="h-3.5 w-3.5 text-[#ffd34d]" />
								{formatRaceDiamonds(raceState.totalPool)}
							</span>
						</div>
					</div>

					<!-- Persistent 3-Car Bet Summary Strip -->
					<div class="mb-2 grid grid-cols-3 gap-1.5">
						{#each raceState.cars as car (car.carId)}
							{@const spec = RACE_CAR_MAP[car.carId]}
							{@const placedForCar = Number(myBets[car.carId] ?? 0)}
							<div
								class="flex items-center gap-1 overflow-hidden rounded-xl border border-white/15 bg-[#1c1345] px-1.5 py-1.5"
							>
								<img
									src={spec.sideImageUrl}
									alt={car.name}
									draggable="false"
									class="h-7 w-8 shrink-0 object-contain"
								/>
								<div class="min-w-0 flex-1 leading-tight">
									<p class="flex items-center gap-0.5 text-[9.5px] font-black tracking-tight text-white tabular-nums">
										<Gem class="h-2.5 w-2.5 shrink-0 text-[#ffd34d]" />
										<span class="truncate">{formatRaceDiamonds(car.pool)}</span>
									</p>
									<p
										class="mt-0.5 flex items-center gap-0.5 text-[9px] font-bold tracking-tight tabular-nums {placedForCar >
										0
											? 'text-[#ffd34d]'
											: 'text-white/45'}"
									>
										<UserRound class="h-2.5 w-2.5 shrink-0" />
										<span class="truncate">{formatRaceDiamonds(placedForCar)}</span>
									</p>
								</div>
							</div>
						{/each}
					</div>

					{#if raceState.phase === 'racing' && raceState.segments && !isShowingResult}
						<!-- TOP RACING BANNER STRIP + CSS RED -> YELLOW -> GREEN TRAFFIC SIGNAL -->
						<div class="overflow-hidden rounded-xl border border-white/20 bg-[#0e0c1d] shadow-2xl">
							<div class="relative h-[58px] w-full overflow-hidden">
								<img
									src={RACE_UI_ASSETS.topBannerUrl}
									alt=""
									draggable="false"
									class="h-full w-full object-cover object-center"
								/>

								{#if activeLightIndex >= 0}
									<div class="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
										<div class="flex items-center gap-2 rounded-full border-2 border-white/60 bg-zinc-950/95 px-3 py-1.5 shadow-2xl">
											<span
												class="signal-lamp h-5 w-5 rounded-full {activeLightIndex === 0
													? 'signal-lamp-red'
													: 'bg-zinc-700/80'}"
											></span>
											<span
												class="signal-lamp h-5 w-5 rounded-full {activeLightIndex === 1
													? 'signal-lamp-yellow'
													: 'bg-zinc-700/80'}"
											></span>
											<span
												class="signal-lamp h-5 w-5 rounded-full {activeLightIndex === 2
													? 'signal-lamp-green'
													: 'bg-zinc-700/80'}"
											></span>
										</div>
									</div>
								{/if}
							</div>

							<div class="race-curb h-2 w-full"></div>

							<!-- 3-Lane Track: object-fit: cover Center-Cropped Roads + Pure CSS GPU Cars -->
							<div class="relative flex w-full" style="height: {TRACK_HEIGHT_PX}px;">
								<div class="race-checkers h-full w-4 shrink-0"></div>

								<div
									bind:this={raceTrackEl}
									class="relative flex h-full flex-1 overflow-hidden bg-[#2b2d34]"
								>
									{#each raceState.segments as seg (seg.slot)}
										<div
											class="h-full shrink-0 overflow-hidden"
											style:width="{seg.pct}%"
										>
											<img
												src={RACE_ROAD_MAP[seg.road]?.textureUrl ?? ''}
												alt=""
												draggable="false"
												class="h-full w-full object-cover object-center"
											/>
										</div>
									{/each}

									{#each raceState.cars as car, idx (car.carId)}
										{@const spec = RACE_CAR_MAP[car.carId]}
										<div
											class="pointer-events-none absolute inset-x-0"
											style="top: {idx * LANE_HEIGHT_PX}px; height: {LANE_HEIGHT_PX}px;"
										>
											<div
												bind:this={carEls[idx]}
												class="race-gpu-car flex items-center justify-start"
												style="width: {CAR_LEN_PX}px; height: {LANE_HEIGHT_PX}px;"
											>
												<img
													src={spec.topImageUrl}
													alt={car.name}
													draggable="false"
													class="h-[34px] w-[68px] shrink-0 object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.7)]"
												/>
											</div>
										</div>
									{/each}
								</div>

								<div class="race-checkers h-full w-4 shrink-0"></div>
							</div>

							<div class="race-curb h-2 w-full"></div>
						</div>
					{:else}
						<!-- PODIUM WINNER RESULT STAGE -->
						{@const winSpec = raceState.winnerCarId ? RACE_CAR_MAP[raceState.winnerCarId] : null}
						<div class="flex flex-col items-center pt-1">
							<div class="relative flex h-[132px] w-full items-center justify-center overflow-hidden">
								<div class="winner-rays pointer-events-none absolute h-44 w-44 rounded-full opacity-55"></div>

								{#if winSpec}
									<img
										src={winSpec.sideImageUrl}
										alt={winSpec.name}
										draggable="false"
										class="relative z-20 -mt-7 h-[76px] w-[124px] object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.7)]"
									/>
								{/if}

								<img
									src={RACE_UI_ASSETS.winnerPodiumUrl}
									alt=""
									draggable="false"
									class="pointer-events-none absolute bottom-0 z-10 h-[76px] w-[176px] object-contain"
								/>
							</div>

							<div
								class="mt-1 w-full rounded-xl border-2 border-white/75 bg-white/12 px-4 py-2.5 text-center backdrop-blur-sm"
							>
								{#if myRoundWinAmount > 0}
									<p class="inline-flex items-center gap-1.5 text-sm font-black tracking-wide text-[#ffd34d] uppercase">
										<Trophy class="h-4 w-4" />
										<span>You Won!</span>
									</p>
									<p class="mt-1 flex items-center justify-center gap-1.5 text-sm font-extrabold text-white tabular-nums">
										<span>You Received</span>
										<Gem class="h-4 w-4 text-[#ffd34d]" />
										<span class="text-[#ffd34d]">{formatRaceDiamonds(myRoundWinAmount)}</span>
									</p>
									<p class="mt-1 text-[11px] font-bold text-white/75 tabular-nums">
										Next Race in {resultRemSec}s
									</p>
								{:else if myRoundTotalBet > 0}
									<p class="text-sm font-black tracking-wide text-rose-300 uppercase">
										Better Luck Next Time
									</p>
									<p class="mt-1 text-xs font-bold text-white/90 tabular-nums">
										{winSpec?.name ?? 'Winner'} Won ({formatRaceOdds(raceState.winnerOdds ?? 0)}x) • Next Race in {resultRemSec}s
									</p>
								{:else}
									<p class="text-sm font-black tracking-wide text-[#ffd34d] uppercase">
										{winSpec?.name ?? 'Winner'} Won ({formatRaceOdds(raceState.winnerOdds ?? 0)}x)
									</p>
									<p class="mt-1 text-xs font-bold text-white/85 tabular-nums">
										Next Race in {resultRemSec}s
									</p>
								{/if}
							</div>
						</div>
					{/if}
				{/if}
			{/if}
		</div>
	</div>

	<!-- VIBELIVE THEME BET CONFIRMATION POPUP -->
	{#if isBetConfirmOpen}
		<button
			type="button"
			aria-label="Cancel bet confirmation"
			onclick={() => {
				if (!isPlacingBet) isBetConfirmOpen = false;
			}}
			class="fixed inset-0 z-[82] bg-black/60"
		></button>

		<div
			class="pointer-events-none fixed inset-0 z-[83] flex items-center justify-center px-6 select-none"
			role="dialog"
			aria-modal="true"
			aria-label="Confirm Bet"
		>
			<div
				class="vibe-sheet-up pointer-events-auto relative w-full max-w-[320px] overflow-hidden rounded-3xl border border-pink-400/35 bg-gradient-to-b from-[#2c1158] via-[#1c0c3f] to-[#120829] p-5 text-center text-white shadow-[0_22px_60px_rgba(0,0,0,0.85)]"
			>
				<div class="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#ff2e93] via-[#a855f7] to-[#ff2e93]"></div>

				<button
					type="button"
					disabled={isPlacingBet}
					onclick={() => (isBetConfirmOpen = false)}
					aria-label="Close confirmation"
					class="absolute top-3 right-3 flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/80 transition hover:bg-white/15 active:scale-90 disabled:opacity-45"
				>
					<X class="h-4 w-4" strokeWidth={2.8} />
				</button>

				<p class="text-sm font-extrabold tracking-wide text-white/90">Confirm Your Bet</p>

				<div
					class="mt-3 inline-flex items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-2.5 text-2xl font-black text-[#ffd34d] tabular-nums"
				>
					<Gem class="h-6 w-6 text-[#ffd34d]" />
					<span>{formatRaceDiamonds(stagedTotal)}</span>
				</div>

				<p class="mt-2 text-xs font-semibold text-white/65">
					{selectedCarIds.map((id) => RACE_CAR_MAP[id]?.name ?? id).join(' • ')}
				</p>

				<div class="mt-4 flex items-center gap-2">
					<button
						type="button"
						disabled={isPlacingBet}
						onclick={() => (isBetConfirmOpen = false)}
						class="flex h-11 flex-1 items-center justify-center rounded-xl border border-white/15 bg-white/[0.07] text-xs font-extrabold text-white/85 transition active:scale-95 disabled:opacity-45"
					>
						Cancel
					</button>

					<button
						type="button"
						disabled={isPlacingBet}
						onclick={() => void handleConfirmBet()}
						class="flex h-11 flex-[1.5] items-center justify-center rounded-xl border border-pink-300/40 bg-gradient-to-r from-[#ff2e93] via-[#ec4899] to-[#a855f7] text-sm font-black tracking-wide text-white shadow-[0_8px_22px_rgba(255,46,147,0.4)] transition active:scale-95 disabled:opacity-50"
					>
						{#if isPlacingBet}
							<Loader2 class="h-4 w-4 animate-spin" />
						{:else}
							Confirm Bet
						{/if}
					</button>
				</div>
			</div>
		</div>
	{/if}

	<!-- SUB-SHEET: Speed Rank / Rules / History & My History / Daily Bet Ranking -->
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
				class="vibe-sheet-up pointer-events-auto flex max-h-[72dvh] w-full max-w-[480px] flex-col rounded-t-[26px] border-t border-white/15 bg-[#14102c] text-white shadow-2xl"
			>
				<!-- Sub-sheet Header -->
				<div class="flex shrink-0 items-center justify-between border-b border-white/10 px-3 py-3">
					<button
						type="button"
						onclick={handleSubSheetBack}
						aria-label="Back"
						class="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white active:scale-90"
					>
						<ChevronLeft class="h-5 w-5" />
					</button>

					{#if activeSubSheet === 'history' && !activeHistoryRound}
						<!-- In-Sheet History / My History Tabs -->
						<div class="flex items-center gap-6">
							<button
								type="button"
								onclick={() => switchHistoryTab('all')}
								class="relative pb-1 text-sm font-black transition {historyTab === 'all'
									? 'text-[#ff2e93]'
									: 'text-white/60'}"
							>
								History
								{#if historyTab === 'all'}
									<span class="absolute inset-x-2 -bottom-0.5 h-[3px] rounded-full bg-[#ff2e93]"></span>
								{/if}
							</button>

							<button
								type="button"
								onclick={() => switchHistoryTab('mine')}
								class="relative pb-1 text-sm font-black transition {historyTab === 'mine'
									? 'text-[#ff2e93]'
									: 'text-white/60'}"
							>
								My History
								{#if historyTab === 'mine'}
									<span class="absolute inset-x-2 -bottom-0.5 h-[3px] rounded-full bg-[#ff2e93]"></span>
								{/if}
							</button>
						</div>
					{:else}
						<h3 class="text-sm font-black tracking-wide text-white">
							{#if activeSubSheet === 'speed'}
								Speed Rank
							{:else if activeSubSheet === 'rules'}
								Rules
							{:else if activeSubSheet === 'leaderboard'}
								Daily Bet Rank
							{:else if activeHistoryRound}
								{activeHistoryRound.winnerCarName}
							{:else}
								History
							{/if}
						</h3>
					{/if}

					<span class="h-8 w-8"></span>
				</div>

				<div class="flex-1 overflow-y-auto px-3.5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
					{#if activeSubSheet === 'speed'}
						<div class="relative mb-3 flex h-14 w-full items-center justify-center overflow-hidden rounded-xl border border-white/15">
							<img
								src={speedRankRoadSpec.textureUrl}
								alt={speedRankRoadSpec.name}
								draggable="false"
								class="absolute inset-0 h-full w-full object-cover object-center"
							/>
							<div class="pointer-events-none absolute inset-0 bg-black/35"></div>
							<span class="road-name-badge relative z-10 rounded-md border border-amber-200/80 bg-[#3a1204]/90 px-3 py-0.5 text-xs font-black tracking-wide text-[#ffe46b] uppercase">
								{speedRankRoadSpec.name}
							</span>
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
								<p class="font-extrabold text-[#ffd34d]">Betting Limits (100 – 5 Cr)</p>
								<p class="mt-1">
									Minimum bet is <span class="font-bold text-white">100 diamonds</span> and maximum bet is <span class="font-bold text-white">5,00,00,000 diamonds</span>. Use <span class="font-bold text-white">- / +</span> to adjust your stake. Selecting multiple cars splits the amount evenly across them.
								</p>
							</div>
						</div>
					{:else if activeSubSheet === 'leaderboard'}
						<!-- DAILY TOTAL DIAMONDS BET LEADERBOARD (MongoDB daily_game_wagers) -->
						<div class="mb-3 flex items-center justify-between rounded-xl border border-amber-300/25 bg-[#1c1740] px-3 py-2">
							<div class="flex items-center gap-2">
								<Trophy class="h-4 w-4 text-[#ffd34d]" />
								<span class="text-xs font-extrabold text-white/90">Today's Total Bet Volume</span>
							</div>
							{#if dailyRankDateKey}
								<span class="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white/75 tabular-nums">
									{dailyRankDateKey}
								</span>
							{/if}
						</div>

						{#if dailyRankMe}
							<div class="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-pink-400/40 bg-gradient-to-r from-[#ff2e93]/18 to-[#a855f7]/18 px-3 py-2.5">
								<div class="flex min-w-0 items-center gap-2.5">
									<span class="w-6 text-center text-xs font-black text-[#ffd34d] tabular-nums">
										#{dailyRankMe.rank}
									</span>
									<div class="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-amber-300/60 bg-[#251f52]">
										{#if dailyRankMe.avatarUrl}
											<img src={dailyRankMe.avatarUrl} alt="" draggable="false" class="h-full w-full object-cover" />
										{:else}
											<div class="flex h-full w-full items-center justify-center">
												<UserRound class="h-4 w-4 text-white/65" />
											</div>
										{/if}
									</div>
									<div class="min-w-0">
										<div class="flex items-center gap-1.5">
											<p class="truncate text-xs font-extrabold text-white">{dailyRankMe.username}</p>
											<span class="shrink-0 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-1.5 py-[1px] text-[9px] font-black text-[#2a0a18]">
												Lv.{dailyRankMe.richLevel}
											</span>
										</div>
										{#if dailyRankMe.userId}
											<p class="text-[10px] font-semibold text-white/55 tabular-nums">ID {dailyRankMe.userId}</p>
										{/if}
									</div>
								</div>
								<div class="shrink-0 text-right">
									<p class="text-[9px] font-bold text-white/60 uppercase">My Today</p>
									<p class="inline-flex items-center gap-1 text-xs font-black text-[#ffd34d] tabular-nums">
										<Gem class="h-3 w-3 text-[#ffd34d]" />
										<span>{formatRaceDiamonds(dailyRankMe.totalWagered)}</span>
									</p>
								</div>
							</div>
						{/if}

						{#if dailyRankLoading}
							<div class="flex h-44 items-center justify-center">
								<Loader2 class="h-6 w-6 animate-spin text-[#ffd34d]" />
							</div>
						{:else if dailyRankError}
							<p class="py-10 text-center text-xs font-semibold text-rose-300">{dailyRankError}</p>
						{:else if dailyRankEntries.length === 0}
							<p class="py-10 text-center text-xs text-white/60">No bets placed yet today.</p>
						{:else}
							<div class="space-y-1.5">
								{#each dailyRankEntries as row (row.uid)}
									<div
										class="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#1c1740]/85 px-2.5 py-2"
									>
										<div class="flex min-w-0 items-center gap-2.5">
											<span
												class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black tabular-nums {row.rank === 1
													? 'bg-amber-400 text-[#2b0b18]'
													: row.rank === 2
														? 'bg-zinc-200 text-zinc-900'
														: row.rank === 3
															? 'bg-amber-700 text-white'
															: 'bg-white/10 text-white/75'}"
											>
												{row.rank}
											</span>

											<div class="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-white/20 bg-[#251f52]">
												{#if row.avatarUrl}
													<img src={row.avatarUrl} alt="" draggable="false" class="h-full w-full object-cover" />
												{:else}
													<div class="flex h-full w-full items-center justify-center">
														<UserRound class="h-4 w-4 text-white/65" />
													</div>
												{/if}
											</div>

											<div class="min-w-0">
												<div class="flex items-center gap-1.5">
													<p class="truncate text-xs font-extrabold text-white">{row.username}</p>
													<span class="shrink-0 rounded-full bg-gradient-to-r from-[#ff2e93] to-[#a855f7] px-1.5 py-[1px] text-[9px] font-black text-white">
														Lv.{row.richLevel}
													</span>
												</div>
												{#if row.userId}
													<p class="mt-0.5 text-[10px] font-semibold text-white/55 tabular-nums">
														ID {row.userId}
													</p>
												{/if}
											</div>
										</div>

										<div class="shrink-0 text-right">
											<p class="inline-flex items-center gap-1 text-xs font-black text-[#ffd34d] tabular-nums">
												<Gem class="h-3.5 w-3.5 text-[#ffd34d]" />
												<span>{formatRaceDiamonds(row.totalWagered)}</span>
											</p>
										</div>
									</div>
								{/each}
							</div>
						{/if}
					{:else}
						<!-- HISTORY & MY HISTORY SUB-SHEET -->
						{#if activeHistoryRound}
							{@const winCar = RACE_CAR_MAP[activeHistoryRound.winnerCarId]}
							<div class="mb-3 flex items-center justify-between rounded-2xl border border-pink-400/25 bg-[#1c1740] p-2.5">
								<div class="flex min-w-0 items-center gap-2.5">
									<img
										src={winCar.sideImageUrl}
										alt={activeHistoryRound.winnerCarName}
										draggable="false"
										class="h-11 w-16 shrink-0 object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)]"
									/>
									<div class="min-w-0">
										<p class="truncate text-xs font-black text-white">
											{activeHistoryRound.winnerCarName}
											<span class="ml-1 rounded-full bg-pink-500/20 px-1.5 py-0.5 text-[10px] text-[#ffd34d]">
												{formatRaceOdds(activeHistoryRound.winnerOdds)}x
											</span>
										</p>
										<p class="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-white/75 tabular-nums">
											<Users class="h-3 w-3" />
											<span>{activeHistoryRound.winnersCount} Winners</span>
											<span class="mx-1 opacity-40">•</span>
											<Gem class="h-3 w-3 text-[#ffd34d]" />
											<span>{formatRaceDiamonds(activeHistoryRound.totalPrizes)}</span>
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
						{:else if historyTab === 'all'}
							<!-- TAB 1: HISTORY TABLE (Time | Result | Winners | Prizes 💎 >) -->
							<div class="overflow-hidden rounded-2xl border border-white/12 bg-[#1c1740]/70">
								<div class="grid grid-cols-[1.15fr_0.95fr_0.8fr_1.15fr] items-center border-b border-white/10 bg-white/[0.05] px-2.5 py-2.5 text-center text-[11px] font-extrabold text-[#ff5ea8]">
									<span>Time</span>
									<span>Result</span>
									<span>Winners</span>
									<span class="inline-flex items-center justify-center gap-1">
										<span>Prizes</span>
										<Gem class="h-3 w-3 text-[#ffd34d]" />
									</span>
								</div>

								{#if historyLoading}
									<div class="flex h-40 items-center justify-center">
										<Loader2 class="h-6 w-6 animate-spin text-[#ffd34d]" />
									</div>
								{:else if historyError}
									<p class="py-10 text-center text-xs font-semibold text-rose-300">{historyError}</p>
								{:else if historyRounds.length === 0}
									<p class="py-10 text-center text-xs text-white/60">No completed races yet.</p>
								{:else}
									<div class="divide-y divide-white/[0.06]">
										{#each historyRounds as hr, idx (hr.roundId)}
											{@const winCar = RACE_CAR_MAP[hr.winnerCarId]}
											<button
												type="button"
												onclick={() => {
													tapHaptic(ImpactStyle.Light);
													selectedHistoryRoundId = hr.roundId;
												}}
												class="grid w-full grid-cols-[1.15fr_0.95fr_0.8fr_1.15fr] items-center px-2.5 py-2 text-center text-[11px] transition active:bg-white/10 {idx % 2 === 1
													? 'bg-white/[0.03]'
													: ''}"
											>
												<span class="font-semibold text-white/80 tabular-nums">
													{formatRaceHistoryTime(hr.settledAtMs)}
												</span>
												<span class="flex items-center justify-center">
													<img
														src={winCar.sideImageUrl}
														alt={hr.winnerCarName}
														draggable="false"
														class="h-7 w-12 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)]"
													/>
												</span>
												<span class="font-bold text-white/90 tabular-nums">
													{hr.winnersCount}
												</span>
												<span class="inline-flex items-center justify-end gap-0.5 font-extrabold text-[#ffd34d] tabular-nums">
													<span class="truncate">{formatRaceDiamonds(hr.totalPrizes)}</span>
													<ChevronRight class="h-3.5 w-3.5 shrink-0 text-white/45" />
												</span>
											</button>
										{/each}
									</div>
								{/if}
							</div>
						{:else}
							<!-- TAB 2: MY HISTORY TABLE (Time | Result | My Bet 💎 | My Prizes 💎) -->
							<div class="overflow-hidden rounded-2xl border border-white/12 bg-[#1c1740]/70">
								<div class="grid grid-cols-[1.15fr_0.9fr_1fr_1fr] items-center border-b border-white/10 bg-white/[0.05] px-2.5 py-2.5 text-center text-[11px] font-extrabold text-[#ff5ea8]">
									<span>Time</span>
									<span>Result</span>
									<span class="inline-flex items-center justify-center gap-1">
										<span>My Bet</span>
										<Gem class="h-3 w-3 text-[#ffd34d]" />
									</span>
									<span class="inline-flex items-center justify-center gap-1">
										<span>My Prizes</span>
										<Gem class="h-3 w-3 text-[#ffd34d]" />
									</span>
								</div>

								{#if myHistoryLoading}
									<div class="flex h-40 items-center justify-center">
										<Loader2 class="h-6 w-6 animate-spin text-[#ffd34d]" />
									</div>
								{:else if myHistoryError}
									<p class="py-10 text-center text-xs font-semibold text-rose-300">{myHistoryError}</p>
								{:else if myHistoryRows.length === 0}
									<p class="py-10 text-center text-xs text-white/60">You haven't placed any bets yet.</p>
								{:else}
									<div class="divide-y divide-white/[0.06]">
										{#each myHistoryRows as row, idx (row.roundId)}
											{@const winCar = row.winnerCarId ? RACE_CAR_MAP[row.winnerCarId] : null}
											<div
												class="grid grid-cols-[1.15fr_0.9fr_1fr_1fr] items-center px-2.5 py-2 text-center text-[11px] {idx % 2 === 1
													? 'bg-white/[0.03]'
													: ''}"
											>
												<span class="font-semibold text-white/80 tabular-nums">
													{formatRaceHistoryTime(row.timeMs)}
												</span>
												<span class="flex items-center justify-center">
													{#if winCar}
														<img
															src={winCar.sideImageUrl}
															alt={winCar.name}
															draggable="false"
															class="h-7 w-12 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)]"
														/>
													{:else if row.payoutStatus === 'refunded'}
														<span class="rounded-full bg-sky-500/20 px-2 py-0.5 text-[9px] font-bold text-sky-300">
															Refunded
														</span>
													{:else}
														<span class="rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-bold text-amber-200">
															Live
														</span>
													{/if}
												</span>
												<span class="font-bold text-white/90 tabular-nums">
													{formatRaceDiamonds(row.myBet)}
												</span>
												<span
													class="font-black tabular-nums {row.myPrize > 0
														? 'text-[#ffd34d]'
														: row.payoutStatus === 'refunded'
															? 'text-sky-300'
															: 'text-white/45'}"
												>
													{row.payoutStatus === 'refunded'
														? 'Refund'
														: formatRaceDiamonds(row.myPrize)}
												</span>
											</div>
										{/each}
									</div>
								{/if}
							</div>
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

	.race-gpu-car {
		will-change: transform;
		transform: translate3d(0px, 0, 0);
		backface-visibility: hidden;
	}

	.race-chevron {
		clip-path: polygon(0% 0%, 91% 0%, 100% 50%, 91% 100%, 0% 100%, 9% 50%);
	}

	.road-name-badge {
		text-shadow: 0 2px 4px rgba(0, 0, 0, 0.85);
	}

	.signal-lamp {
		transition:
			background-color 140ms ease,
			box-shadow 140ms ease,
			transform 140ms ease;
	}

	.signal-lamp-red {
		background: radial-gradient(circle at 35% 30%, #fda4af, #f43f5e 60%, #9f1239);
		box-shadow: 0 0 14px #f43f5e, 0 0 24px rgba(244, 63, 94, 0.7);
		transform: scale(1.1);
	}

	.signal-lamp-yellow {
		background: radial-gradient(circle at 35% 30%, #fef08a, #facc15 60%, #a16207);
		box-shadow: 0 0 14px #facc15, 0 0 24px rgba(250, 204, 21, 0.7);
		transform: scale(1.1);
	}

	.signal-lamp-green {
		background: radial-gradient(circle at 35% 30%, #a7f3d0, #10b981 60%, #047857);
		box-shadow: 0 0 16px #34d399, 0 0 28px rgba(52, 211, 153, 0.85);
		transform: scale(1.14);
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

	.winner-rays {
		background: repeating-conic-gradient(
			from 0deg,
			rgba(255, 211, 77, 0.42) 0deg 14deg,
			transparent 14deg 30deg
		);
		-webkit-mask-image: radial-gradient(circle, #000 22%, transparent 72%);
		mask-image: radial-gradient(circle, #000 22%, transparent 72%);
		animation: rays-spin 9s linear infinite;
	}

	@keyframes rays-spin {
		from {
			transform: rotate(0deg);
		}
		to {
			transform: rotate(360deg);
		}
	}
</style>
