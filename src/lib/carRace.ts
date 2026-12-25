import { buildGamesWsUrl, gamesApiFetch } from '#lib/apiConfig';
import { auth } from '#lib/firebase';

export type RaceRoadId = 'expressway' | 'highway' | 'dirt' | 'bumpy' | 'potholes' | 'desert';

export type RaceCarId =
	| 'supercar'
	| 'sports_car'
	| 'car'
	| 'suv'
	| 'orv'
	| 'stock_car'
	| 'monster_truck'
	| 'motorcycle'
	| 'atv';

export type RacePhase = 'betting' | 'racing' | 'result';
export type RaceWinnerTier = 'high' | 'mid' | 'jackpot';

export interface RaceRoadSpec {
	id: RaceRoadId;
	name: string;
	shortName: string;
	textureUrl: string;
	accentColor: string;
}

export interface RaceCarSpec {
	id: RaceCarId;
	name: string;
	sideImageUrl: string;
	topImageUrl: string;
	speeds: Record<RaceRoadId, number>;
}

export interface RaceCarSpeedRank {
	rank: number;
	car: RaceCarSpec;
	speed: number;
}

export interface RaceSegmentSpec {
	slot: number;
	road: RaceRoadId;
	pct: number;
	lengthUnits: number;
}

export interface RaceCarTrackTiming {
	carId: RaceCarId;
	s1Ms: number;
	s2Ms: number;
	finishMs: number;
	rank: number;
}

export interface CarRacePublicCar {
	carId: RaceCarId;
	name: string;
	standardOdds: number;
	dynamicOdds: number;
	pool: number;
}

export interface CarRacePublicState {
	roundId: string;
	roundNumber: number;
	phase: RacePhase;
	bettingStartMs: number;
	bettingEndMs: number;
	raceStartAtMs?: number;
	raceEndAtMs?: number;
	resultEndAtMs?: number;
	revealedSlot: number;
	revealedRoad: RaceRoadId;
	cars: CarRacePublicCar[];
	participantsCount: number;
	totalPool: number;
	segments?: RaceSegmentSpec[];
	winnerCarId?: RaceCarId;
	winnerCarName?: string;
	winnerTier?: RaceWinnerTier;
	winnerOdds?: number;
	winnerDurationMs?: number;
	tracks?: Record<string, RaceCarTrackTiming>;
	updatedAtMs: number;
}

export interface CarRaceHistoryEntry {
	username: string;
	avatarUrl: string;
	richLevel: number;
	betAmount: number;
	winAmount: number;
}

export interface CarRaceHistoryRound {
	roundId: string;
	roundNumber: number;
	winnerCarId: RaceCarId;
	winnerCarName: string;
	winnerTier?: RaceWinnerTier;
	winnerOdds: number;
	segments: RaceSegmentSpec[];
	participantsCount: number;
	winnersCount: number;
	totalPool: number;
	totalPrizes: number;
	settledAtMs: number;
	results: CarRaceHistoryEntry[];
}

export interface CarRaceMyHistoryEntry {
	roundId: string;
	roundNumber: number;
	timeMs: number;
	winnerCarId?: RaceCarId;
	winnerCarName?: string;
	myBet: number;
	myPrize: number;
	payoutStatus: string;
}

export interface DailyWagerLeaderboardEntry {
	rank: number;
	uid: string;
	userId?: string;
	username: string;
	avatarUrl: string;
	richLevel: number;
	totalWagered: number;
	betsCount: number;
}

export interface DailyWagerLeaderboardResponse {
	dateKey: string;
	gameId?: string;
	entries: DailyWagerLeaderboardEntry[];
	me: DailyWagerLeaderboardEntry | null;
}

export interface CarRaceStateApiResponse {
	state: CarRacePublicState;
	walletBalance: number;
	myBets: Record<string, number>;
	serverTimeMs: number;
	estimatedOffsetMs: number;
}

export interface CarRaceBetApiResponse {
	ok: boolean;
	roundId: string;
	totalBet: number;
	walletBalance: number;
	myBets: Record<string, number>;
	state?: CarRacePublicState;
	serverTimeMs: number;
	estimatedOffsetMs: number;
}

export interface CarRacePayoutEvent {
	roundId: string;
	winAmount: number;
	walletBalance: number;
	serverTimeMs: number;
}

export interface CarRaceWSHandlers {
	onState: (
		state: CarRacePublicState,
		estimatedOffsetMs: number,
		myBets?: Record<string, number>
	) => void;
	onPayout?: (event: CarRacePayoutEvent) => void;
	onStatus?: (connected: boolean) => void;
}

const ASSET_BASE = '/car-race/car-race-assets-pack';

export const RACE_RESULT_SOUND_URL = '/car-race/mixkit-retro-game-notification-212.wav';

export const RACE_MIN_BET = 100;
export const RACE_MAX_BET = 50_000_000; // 5 Crore diamonds max

// Clean progressive bet steps from 100 diamonds up to 5 Crore
export const RACE_BET_STEPS: readonly number[] = [
	100, 200, 500, 1_000, 2_000, 5_000,
	10_000, 25_000, 50_000, 100_000, 250_000, 500_000,
	1_000_000, 2_500_000, 5_000_000, 10_000_000, 25_000_000, 50_000_000
];

export const RACE_UI_ASSETS = {
	logoUrl: `${ASSET_BASE}/ui/viberace-logo.webp`,
	topBannerUrl: `${ASSET_BASE}/ui/race-top-banner.webp`,
	winnerPodiumUrl: `${ASSET_BASE}/ui/winner-podium.webp`
} as const;

export const RACE_ROADS: readonly RaceRoadSpec[] = [
	{
		id: 'expressway',
		name: 'Expressway',
		shortName: 'Expressway',
		textureUrl: `${ASSET_BASE}/roads-game/Expressway.webp`,
		accentColor: '#94a3b8'
	},
	{
		id: 'highway',
		name: 'Highway',
		shortName: 'Highway',
		textureUrl: `${ASSET_BASE}/roads-game/Highway.webp`,
		accentColor: '#facc15'
	},
	{
		id: 'dirt',
		name: 'Dirt Road',
		shortName: 'Dirt',
		textureUrl: `${ASSET_BASE}/roads-game/Dirt.webp`,
		accentColor: '#b45309'
	},
	{
		id: 'bumpy',
		name: 'Bumpy Road',
		shortName: 'Bumpy',
		textureUrl: `${ASSET_BASE}/roads-game/Bumpy.webp`,
		accentColor: '#a16207'
	},
	{
		id: 'potholes',
		name: 'Potholes Road',
		shortName: 'Potholes',
		textureUrl: `${ASSET_BASE}/roads-game/Potholes.webp`,
		accentColor: '#64748b'
	},
	{
		id: 'desert',
		name: 'Desert',
		shortName: 'Desert',
		textureUrl: `${ASSET_BASE}/roads-game/Desert.webp`,
		accentColor: '#eab308'
	}
] as const;

export const RACE_CARS: readonly RaceCarSpec[] = [
	{
		id: 'supercar',
		name: 'Supercar',
		sideImageUrl: `${ASSET_BASE}/cars-side-view/01_supercar.png`,
		topImageUrl: `${ASSET_BASE}/cars-top-view/01_supercar.png`,
		speeds: {
			expressway: 400,
			highway: 320,
			dirt: 100,
			bumpy: 60,
			potholes: 32,
			desert: 40
		}
	},
	{
		id: 'sports_car',
		name: 'Sports Car',
		sideImageUrl: `${ASSET_BASE}/cars-side-view/02_sports_car.png`,
		topImageUrl: `${ASSET_BASE}/cars-top-view/02_sports_car.png`,
		speeds: {
			expressway: 300,
			highway: 240,
			dirt: 120,
			bumpy: 66,
			potholes: 36,
			desert: 45
		}
	},
	{
		id: 'car',
		name: 'Car',
		sideImageUrl: `${ASSET_BASE}/cars-side-view/03_car.png`,
		topImageUrl: `${ASSET_BASE}/cars-top-view/03_car.png`,
		speeds: {
			expressway: 250,
			highway: 200,
			dirt: 130,
			bumpy: 75,
			potholes: 45,
			desert: 50
		}
	},
	{
		id: 'suv',
		name: 'SUV',
		sideImageUrl: `${ASSET_BASE}/cars-side-view/04_suv.png`,
		topImageUrl: `${ASSET_BASE}/cars-top-view/04_suv.png`,
		speeds: {
			expressway: 190,
			highway: 152,
			dirt: 137,
			bumpy: 76,
			potholes: 48,
			desert: 57
		}
	},
	{
		id: 'orv',
		name: 'ORV',
		sideImageUrl: `${ASSET_BASE}/cars-side-view/05_orv.png`,
		topImageUrl: `${ASSET_BASE}/cars-top-view/05_orv.png`,
		speeds: {
			expressway: 140,
			highway: 112,
			dirt: 92,
			bumpy: 91,
			potholes: 49,
			desert: 70
		}
	},
	{
		id: 'stock_car',
		name: 'Stock Car',
		sideImageUrl: `${ASSET_BASE}/cars-side-view/06_stock_car.png`,
		topImageUrl: `${ASSET_BASE}/cars-top-view/06_stock_car.png`,
		speeds: {
			expressway: 100,
			highway: 100,
			dirt: 80,
			bumpy: 80,
			potholes: 60,
			desert: 80
		}
	},
	{
		id: 'monster_truck',
		name: 'Monster Truck',
		sideImageUrl: `${ASSET_BASE}/cars-side-view/07_monster_truck.png`,
		topImageUrl: `${ASSET_BASE}/cars-top-view/07_monster_truck.png`,
		speeds: {
			expressway: 110,
			highway: 99,
			dirt: 66,
			bumpy: 99,
			potholes: 77,
			desert: 55
		}
	},
	{
		id: 'motorcycle',
		name: 'Motorcycle',
		sideImageUrl: `${ASSET_BASE}/cars-side-view/08_motorcycle.png`,
		topImageUrl: `${ASSET_BASE}/cars-top-view/08_motorcycle.png`,
		speeds: {
			expressway: 90,
			highway: 86,
			dirt: 77,
			bumpy: 81,
			potholes: 63,
			desert: 63
		}
	},
	{
		id: 'atv',
		name: 'ATV',
		sideImageUrl: `${ASSET_BASE}/cars-side-view/09_atv.png`,
		topImageUrl: `${ASSET_BASE}/cars-top-view/09_atv.png`,
		speeds: {
			expressway: 80,
			highway: 80,
			dirt: 76,
			bumpy: 72,
			potholes: 72,
			desert: 72
		}
	}
] as const;

export const RACE_ROAD_MAP: Record<RaceRoadId, RaceRoadSpec> = Object.fromEntries(
	RACE_ROADS.map((road) => [road.id, road])
) as Record<RaceRoadId, RaceRoadSpec>;

export const RACE_CAR_MAP: Record<RaceCarId, RaceCarSpec> = Object.fromEntries(
	RACE_CARS.map((car) => [car.id, car])
) as Record<RaceCarId, RaceCarSpec>;

export function isRaceRoadId(value: string): value is RaceRoadId {
	return Object.prototype.hasOwnProperty.call(RACE_ROAD_MAP, value);
}

export function isRaceCarId(value: string): value is RaceCarId {
	return Object.prototype.hasOwnProperty.call(RACE_CAR_MAP, value);
}

export function getCarSpeedOnRoad(carId: RaceCarId, roadId: RaceRoadId): number {
	return RACE_CAR_MAP[carId]?.speeds[roadId] ?? 0;
}

export function getSpeedRankForRoad(roadId: RaceRoadId): RaceCarSpeedRank[] {
	return [...RACE_CARS]
		.sort((a, b) => b.speeds[roadId] - a.speeds[roadId])
		.map((car, index) => ({
			rank: index + 1,
			car,
			speed: car.speeds[roadId]
		}));
}

export function formatRaceDiamonds(amount: number): string {
	return Math.max(0, Math.floor(Number(amount) || 0)).toLocaleString('en-IN');
}

export function formatRaceOdds(odds: number): string {
	const num = Number(odds);
	if (!Number.isFinite(num) || num <= 0) return '—';
	return num.toFixed(1);
}

export function formatRaceHistoryTime(ms: number): string {
	if (!Number.isFinite(ms) || ms <= 0) return '—';
	const d = new Date(ms);
	const mm = String(d.getMonth() + 1).padStart(2, '0');
	const dd = String(d.getDate()).padStart(2, '0');
	const hh = String(d.getHours()).padStart(2, '0');
	const min = String(d.getMinutes()).padStart(2, '0');
	return `${mm}.${dd} ${hh}:${min}`;
}

// Matches backend gamestore.ISTDateKey (UTC+05:30) regardless of device timezone
export function getIstDateKey(offsetDays = 0): string {
	const istOffsetMs = (5 * 60 + 30) * 60 * 1000;
	const target = new Date(Date.now() + istOffsetMs + offsetDays * 86_400_000);
	const y = target.getUTCFullYear();
	const m = String(target.getUTCMonth() + 1).padStart(2, '0');
	const d = String(target.getUTCDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

// Matches backend carrace.ComputeWinningPayout (8% house edge strictly on losing pool)
export function computeCarRaceWinningPayout(
	betAmount: number,
	totalPool: number,
	winCarPool: number
): number {
	const bet = Math.floor(Number(betAmount) || 0);
	const total = Math.floor(Number(totalPool) || 0);
	const winPool = Math.floor(Number(winCarPool) || 0);
	if (bet <= 0 || winPool <= 0) return 0;

	const losingPool = Math.max(0, total - winPool);
	const distributableProfit = Math.floor(losingPool * 0.92);
	const profitShare = Math.floor((bet * distributableProfit) / winPool);
	const payout = bet + profitShare;
	const maxPay = Math.floor(bet * 15);
	return Math.min(payout, maxPay);
}

export function computeRaceBetSlabs(availableDiamonds: number): number[] {
	const cap = Math.min(RACE_MAX_BET, Math.max(0, Math.floor(Number(availableDiamonds) || 0)));
	if (cap < RACE_MIN_BET) return [];

	const slabs = RACE_BET_STEPS.filter((step) => step >= RACE_MIN_BET && step <= cap);
	if (!slabs.includes(cap)) {
		slabs.push(cap);
	}
	return slabs.sort((a, b) => a - b);
}

export function computeDefaultBetAmount(availableDiamonds: number, savedAmount = 0): number {
	const cap = Math.min(RACE_MAX_BET, Math.max(0, Math.floor(Number(availableDiamonds) || 0)));
	if (cap < RACE_MIN_BET) return 0;

	if (savedAmount >= RACE_MIN_BET) {
		return Math.min(cap, Math.floor(savedAmount));
	}
	if (cap >= 10_000) return 1_000;
	if (cap >= 1_000) return 500;
	return RACE_MIN_BET;
}

export function splitTotalBetAcrossCars(
	totalAmount: number,
	selectedCarIds: readonly RaceCarId[]
): Record<string, number> {
	const total = Math.max(0, Math.floor(Number(totalAmount) || 0));
	const count = selectedCarIds.length;
	const result: Record<string, number> = {};
	if (total <= 0 || count === 0) return result;

	const base = Math.floor(total / count);
	const rem = total % count;
	selectedCarIds.forEach((carId, idx) => {
		const share = base + (idx < rem ? 1 : 0);
		if (share > 0) {
			result[carId] = share;
		}
	});
	return result;
}

function asArray<T = unknown>(raw: unknown): T[] {
	if (Array.isArray(raw)) return raw as T[];
	if (raw && typeof raw === 'object') return Object.values(raw) as T[];
	return [];
}

function parseWinnerTier(raw: unknown): RaceWinnerTier | undefined {
	if (raw === 'high' || raw === 'mid' || raw === 'jackpot') return raw;
	return undefined;
}

function parseSegments(raw: unknown): RaceSegmentSpec[] {
	return asArray<Record<string, unknown>>(raw)
		.map((s, idx) => {
			const roadStr = String(s?.road ?? '').trim();
			if (!isRaceRoadId(roadStr)) return null;
			return {
				slot: Number.isFinite(Number(s?.slot)) ? Number(s.slot) : idx,
				road: roadStr,
				pct: Math.max(0, Number(s?.pct ?? 0)),
				lengthUnits: Math.max(0, Number(s?.lengthUnits ?? 0))
			} satisfies RaceSegmentSpec;
		})
		.filter((item): item is RaceSegmentSpec => Boolean(item))
		.sort((a, b) => a.slot - b.slot);
}

export function parseCarRacePublicState(raw: unknown): CarRacePublicState | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;

	const roundId = typeof r.roundId === 'string' ? r.roundId.trim() : '';
	if (!roundId) return null;

	const phaseRaw = typeof r.phase === 'string' ? r.phase : 'betting';
	const phase: RacePhase =
		phaseRaw === 'racing' || phaseRaw === 'result' ? phaseRaw : 'betting';

	const revealedRoadStr = String(r.revealedRoad ?? '').trim();
	const revealedRoad: RaceRoadId = isRaceRoadId(revealedRoadStr) ? revealedRoadStr : 'highway';
	const revealedSlotRaw = Number(r.revealedSlot ?? 0);
	const revealedSlot =
		Number.isFinite(revealedSlotRaw) && revealedSlotRaw >= 0 && revealedSlotRaw <= 2
			? revealedSlotRaw
			: 0;

	const cars: CarRacePublicCar[] = asArray<Record<string, unknown>>(r.cars)
		.map((c) => {
			const cid = String(c?.carId ?? '').trim();
			if (!isRaceCarId(cid)) return null;
			return {
				carId: cid,
				name: String(c?.name ?? RACE_CAR_MAP[cid].name).trim() || RACE_CAR_MAP[cid].name,
				standardOdds: Number(c?.standardOdds ?? 0),
				dynamicOdds: Number(c?.dynamicOdds ?? 0),
				pool: Math.max(0, Number(c?.pool ?? 0))
			} satisfies CarRacePublicCar;
		})
		.filter((item): item is CarRacePublicCar => Boolean(item));

	if (cars.length === 0) return null;

	const segments = parseSegments(r.segments);
	const winnerCarStr = String(r.winnerCarId ?? '').trim();
	const winnerCarId = isRaceCarId(winnerCarStr) ? winnerCarStr : undefined;

	let tracks: Record<string, RaceCarTrackTiming> | undefined;
	if (r.tracks && typeof r.tracks === 'object') {
		tracks = {};
		for (const [k, v] of Object.entries(r.tracks as Record<string, unknown>)) {
			if (!isRaceCarId(k) || !v || typeof v !== 'object') continue;
			const tv = v as Record<string, unknown>;
			tracks[k] = {
				carId: k,
				s1Ms: Math.max(0, Number(tv.s1Ms ?? 0)),
				s2Ms: Math.max(0, Number(tv.s2Ms ?? 0)),
				finishMs: Math.max(0, Number(tv.finishMs ?? 0)),
				rank: Math.max(1, Number(tv.rank ?? 1))
			};
		}
	}

	return {
		roundId,
		roundNumber: Math.max(0, Number(r.roundNumber ?? 0)),
		phase,
		bettingStartMs: Number(r.bettingStartMs ?? 0),
		bettingEndMs: Number(r.bettingEndMs ?? 0),
		raceStartAtMs: r.raceStartAtMs ? Number(r.raceStartAtMs) : undefined,
		raceEndAtMs: r.raceEndAtMs ? Number(r.raceEndAtMs) : undefined,
		resultEndAtMs: r.resultEndAtMs ? Number(r.resultEndAtMs) : undefined,
		revealedSlot,
		revealedRoad,
		cars,
		participantsCount: Math.max(0, Number(r.participantsCount ?? 0)),
		totalPool: Math.max(0, Number(r.totalPool ?? 0)),
		segments: segments.length > 0 ? segments : undefined,
		winnerCarId,
		winnerCarName: typeof r.winnerCarName === 'string' ? r.winnerCarName.trim() : undefined,
		winnerTier: parseWinnerTier(r.winnerTier),
		winnerOdds: r.winnerOdds ? Number(r.winnerOdds) : undefined,
		winnerDurationMs: r.winnerDurationMs ? Number(r.winnerDurationMs) : undefined,
		tracks,
		updatedAtMs: Number(r.updatedAtMs ?? 0)
	};
}

export function parseCarRaceHistoryRound(raw: unknown): CarRaceHistoryRound | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	const roundId = typeof r.roundId === 'string' ? r.roundId.trim() : '';
	const winCarStr = String(r.winnerCarId ?? '').trim();
	if (!roundId || !isRaceCarId(winCarStr)) return null;

	const results: CarRaceHistoryEntry[] = asArray<Record<string, unknown>>(r.results).map(
		(item) => ({
			username: String(item?.username ?? 'User').trim() || 'User',
			avatarUrl: String(item?.avatarUrl ?? '').trim(),
			richLevel: Math.max(0, Number(item?.richLevel ?? 0)),
			betAmount: Math.max(0, Number(item?.betAmount ?? 0)),
			winAmount: Math.max(0, Number(item?.winAmount ?? 0))
		})
	);

	const fallbackWinners = results.filter((x) => x.winAmount > 0).length;
	const fallbackPrizes = results.reduce((sum, x) => sum + x.winAmount, 0);

	return {
		roundId,
		roundNumber: Math.max(0, Number(r.roundNumber ?? 0)),
		winnerCarId: winCarStr,
		winnerCarName: String(r.winnerCarName ?? RACE_CAR_MAP[winCarStr].name).trim(),
		winnerTier: parseWinnerTier(r.winnerTier),
		winnerOdds: Number(r.winnerOdds ?? 0),
		segments: parseSegments(r.segments),
		participantsCount: Math.max(0, Number(r.participantsCount ?? 0)),
		winnersCount: Math.max(0, Number(r.winnersCount ?? fallbackWinners)),
		totalPool: Math.max(0, Number(r.totalPool ?? 0)),
		totalPrizes: Math.max(0, Number(r.totalPrizes ?? fallbackPrizes)),
		settledAtMs: Number(r.settledAtMs ?? 0),
		results
	};
}

function parseMyHistoryEntry(raw: unknown): CarRaceMyHistoryEntry | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	const roundId = typeof r.roundId === 'string' ? r.roundId.trim() : '';
	if (!roundId) return null;

	const winCarStr = String(r.winnerCarId ?? '').trim();
	const winnerCarId = isRaceCarId(winCarStr) ? winCarStr : undefined;

	return {
		roundId,
		roundNumber: Math.max(0, Number(r.roundNumber ?? 0)),
		timeMs: Number(r.timeMs ?? 0),
		winnerCarId,
		winnerCarName: typeof r.winnerCarName === 'string' ? r.winnerCarName.trim() : undefined,
		myBet: Math.max(0, Number(r.myBet ?? 0)),
		myPrize: Math.max(0, Number(r.myPrize ?? 0)),
		payoutStatus: String(r.payoutStatus ?? 'pending')
	};
}

function parseDailyWagerEntry(raw: unknown): DailyWagerLeaderboardEntry | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	const uid = typeof r.uid === 'string' ? r.uid.trim() : '';
	if (!uid) return null;

	return {
		rank: Math.max(1, Number(r.rank ?? 1)),
		uid,
		userId: typeof r.userId === 'string' ? r.userId.trim() : undefined,
		username: String(r.username ?? 'User').trim() || 'User',
		avatarUrl: String(r.avatarUrl ?? '').trim(),
		richLevel: Math.max(0, Number(r.richLevel ?? 0)),
		totalWagered: Math.max(0, Number(r.totalWagered ?? 0)),
		betsCount: Math.max(0, Number(r.betsCount ?? 0))
	};
}

function createRaceRequestId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
	}
	return `rc_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function requireIdToken(): Promise<string> {
	const currentUser = auth.currentUser;
	if (!currentUser) {
		throw new Error('Please sign in again.');
	}
	return currentUser.getIdToken();
}

export async function fetchCarRaceState(): Promise<CarRaceStateApiResponse> {
	const idToken = await requireIdToken();
	const t0 = Date.now();
	const res = await gamesApiFetch('/games/car-race/state', {
		headers: { Authorization: `Bearer ${idToken}` }
	});
	const t1 = Date.now();
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || `Unable to load Vibe Race (HTTP ${res.status}).`);
	}
	const parsedState = parseCarRacePublicState(data.state);
	if (!parsedState) {
		throw new Error('Invalid race state received.');
	}
	const serverTimeMs = Number(data.serverTimeMs ?? t1);
	return {
		state: parsedState,
		walletBalance: Math.max(0, Number(data.walletBalance ?? 0)),
		myBets:
			data.myBets && typeof data.myBets === 'object'
				? (data.myBets as Record<string, number>)
				: {},
		serverTimeMs,
		estimatedOffsetMs: serverTimeMs - Math.round((t0 + t1) / 2)
	};
}

export async function placeCarRaceBet(
	roundId: string,
	bets: Record<string, number>,
	roomId = ''
): Promise<CarRaceBetApiResponse> {
	const idToken = await requireIdToken();
	const t0 = Date.now();
	const res = await gamesApiFetch('/games/car-race/bet', {
		method: 'POST',
		retryOnFailover: false,
		headers: {
			'Content-Type': 'application/json',
			Authorization: `Bearer ${idToken}`
		},
		body: JSON.stringify({
			roundId,
			roomId: roomId.trim(),
			bets,
			requestId: createRaceRequestId()
		})
	});
	const t1 = Date.now();
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || 'Could not place bet.');
	}
	const serverTimeMs = Number(data.serverTimeMs ?? t1);
	return {
		ok: Boolean(data.ok),
		roundId: String(data.roundId ?? roundId),
		totalBet: Math.max(0, Number(data.totalBet ?? 0)),
		walletBalance: Math.max(0, Number(data.walletBalance ?? 0)),
		myBets:
			data.myBets && typeof data.myBets === 'object'
				? (data.myBets as Record<string, number>)
				: {},
		state: parseCarRacePublicState(data.state) ?? undefined,
		serverTimeMs,
		estimatedOffsetMs: serverTimeMs - Math.round((t0 + t1) / 2)
	};
}

export async function fetchCarRaceHistory(): Promise<CarRaceHistoryRound[]> {
	const idToken = await requireIdToken();
	const res = await gamesApiFetch('/games/car-race/history', {
		headers: { Authorization: `Bearer ${idToken}` }
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || 'Unable to load history.');
	}
	return asArray(data.history)
		.map((item) => parseCarRaceHistoryRound(item))
		.filter((item): item is CarRaceHistoryRound => Boolean(item))
		.sort((a, b) => b.settledAtMs - a.settledAtMs);
}

export async function fetchCarRaceMyHistory(): Promise<CarRaceMyHistoryEntry[]> {
	const idToken = await requireIdToken();
	const res = await gamesApiFetch('/games/car-race/my-history', {
		headers: { Authorization: `Bearer ${idToken}` }
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || 'Unable to load your history.');
	}
	return asArray(data.history)
		.map((item) => parseMyHistoryEntry(item))
		.filter((item): item is CarRaceMyHistoryEntry => Boolean(item))
		.sort((a, b) => b.timeMs - a.timeMs);
}

export async function fetchDailyWagerLeaderboard(
	limit = 50,
	date?: string,
	gameId?: string
): Promise<DailyWagerLeaderboardResponse> {
	const idToken = await requireIdToken();
	const params = new URLSearchParams({ limit: String(limit) });
	const cleanDate = date?.trim();
	if (cleanDate) {
		params.set('date', cleanDate);
	}
	const cleanGameId = gameId?.trim();
	if (cleanGameId) {
		params.set('gameId', cleanGameId);
	}
	const res = await gamesApiFetch(`/leaderboard/daily-wager?${params.toString()}`, {
		headers: { Authorization: `Bearer ${idToken}` }
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || 'Unable to load daily ranking.');
	}
	const entries = asArray(data.entries)
		.map((item) => parseDailyWagerEntry(item))
		.filter((item): item is DailyWagerLeaderboardEntry => Boolean(item));
	const me = parseDailyWagerEntry(data.me);
	return {
		dateKey: String(data.dateKey ?? ''),
		gameId: typeof data.gameId === 'string' ? data.gameId : undefined,
		entries,
		me
	};
}

export function connectCarRaceWS(handlers: CarRaceWSHandlers): () => void {
	let closed = false;
	let socket: WebSocket | null = null;
	let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	let pingTimer: ReturnType<typeof setInterval> | null = null;
	let attempt = 0;

	const clearTimers = () => {
		if (reconnectTimer) {
			clearTimeout(reconnectTimer);
			reconnectTimer = null;
		}
		if (pingTimer) {
			clearInterval(pingTimer);
			pingTimer = null;
		}
	};

	const scheduleReconnect = () => {
		if (closed) return;
		const delay = Math.min(4000, 1200 * Math.max(1, attempt));
		attempt += 1;
		reconnectTimer = setTimeout(() => {
			void openSocket();
		}, delay);
	};

	const openSocket = async () => {
		if (closed || typeof WebSocket === 'undefined') return;
		try {
			const idToken = await requireIdToken();
			const url = await buildGamesWsUrl('car_race', idToken);
			if (closed) return;

			const ws = new WebSocket(url);
			socket = ws;

			ws.onopen = () => {
				if (closed) {
					ws.close();
					return;
				}
				attempt = 0;
				handlers.onStatus?.(true);
				pingTimer = setInterval(() => {
					if (ws.readyState === WebSocket.OPEN) {
						ws.send('ping');
					}
				}, 25_000);
			};

			ws.onmessage = (event) => {
				if (closed || typeof event.data !== 'string') return;
				try {
					const msg = JSON.parse(event.data) as Record<string, unknown>;
					const now = Date.now();
					const serverTimeMs = Number(msg.serverTimeMs ?? now);
					const offsetMs = Number.isFinite(serverTimeMs) ? serverTimeMs - now : 0;

					if (msg.type === 'race_state') {
						const parsed = parseCarRacePublicState(msg.state);
						if (!parsed) return;
						const myBets =
							msg.myBets && typeof msg.myBets === 'object'
								? (msg.myBets as Record<string, number>)
								: undefined;
						handlers.onState(parsed, offsetMs, myBets);
					} else if (msg.type === 'race_payout') {
						handlers.onPayout?.({
							roundId: String(msg.roundId ?? ''),
							winAmount: Math.max(0, Number(msg.winAmount ?? 0)),
							walletBalance: Math.max(0, Number(msg.walletBalance ?? 0)),
							serverTimeMs
						});
					}
				} catch {
					// Ignore malformed WS frame
				}
			};

			ws.onerror = () => {
				// onclose triggers reconnect
			};

			ws.onclose = () => {
				clearTimers();
				handlers.onStatus?.(false);
				if (!closed) {
					scheduleReconnect();
				}
			};
		} catch {
			handlers.onStatus?.(false);
			scheduleReconnect();
		}
	};

	void openSocket();

	return () => {
		closed = true;
		clearTimers();
		if (socket) {
			try {
				socket.close();
			} catch {
				// Ignore close error
			}
			socket = null;
		}
	};
}
