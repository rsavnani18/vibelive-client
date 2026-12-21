import { apiFetch } from '#lib/apiConfig';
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
	textureUrl: string; // roads-game/ (clean seamless 480x360 3-lane vector texture, no text)
	bannerUrl: string; // roads-show/ (preview banner with readable road name)
	accentColor: string;
}

export interface RaceCarSpec {
	id: RaceCarId;
	name: string;
	sideImageUrl: string; // cars-side-view/
	topImageUrl: string; // cars-top-view/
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
	totalPool: number;
	settledAtMs: number;
	results: CarRaceHistoryEntry[];
}

export interface CarRaceStateApiResponse {
	state: CarRacePublicState;
	walletBalance: number;
	myBets: Record<string, number>;
	serverTimeMs: number;
}

export interface CarRaceTickApiResponse {
	state: CarRacePublicState;
	walletBalance: number;
	serverTimeMs: number;
}

export interface CarRaceBetApiResponse {
	ok: boolean;
	roundId: string;
	totalBet: number;
	walletBalance: number;
	myBets: Record<string, number>;
	serverTimeMs: number;
}

const ASSET_BASE = '/car-race/car-race-assets-pack';

export const RACE_RTDB_CURRENT_PATH = 'games/car_race/current';
export const RACE_RTDB_HISTORY_PATH = 'games/car_race/history';
export const RACE_BET_PERCENTS: readonly number[] = [5, 10, 20, 35, 50, 75, 100];

// Zero-server-cost local road specs & seamless 2D vector track textures
export const RACE_ROADS: readonly RaceRoadSpec[] = [
	{
		id: 'expressway',
		name: 'Expressway',
		shortName: 'Expressway',
		textureUrl: `${ASSET_BASE}/roads-game/expressway.png`,
		bannerUrl: `${ASSET_BASE}/roads-show/expressway.png`,
		accentColor: '#94a3b8'
	},
	{
		id: 'highway',
		name: 'Highway',
		shortName: 'Highway',
		textureUrl: `${ASSET_BASE}/roads-game/highway.png`,
		bannerUrl: `${ASSET_BASE}/roads-show/highway.png`,
		accentColor: '#facc15'
	},
	{
		id: 'dirt',
		name: 'Dirt Road',
		shortName: 'Dirt',
		textureUrl: `${ASSET_BASE}/roads-game/dirt-road.png`,
		bannerUrl: `${ASSET_BASE}/roads-show/dirt-road.png`,
		accentColor: '#b45309'
	},
	{
		id: 'bumpy',
		name: 'Bumpy Road',
		shortName: 'Bumpy',
		textureUrl: `${ASSET_BASE}/roads-game/bumpy-road.png`,
		bannerUrl: `${ASSET_BASE}/roads-show/bumpy-road.png`,
		accentColor: '#a16207'
	},
	{
		id: 'potholes',
		name: 'Potholes Road',
		shortName: 'Potholes',
		textureUrl: `${ASSET_BASE}/roads-game/potholes-road.png`,
		bannerUrl: `${ASSET_BASE}/roads-show/potholes-road.png`,
		accentColor: '#64748b'
	},
	{
		id: 'desert',
		name: 'Desert',
		shortName: 'Desert',
		textureUrl: `${ASSET_BASE}/roads-game/desert.png`,
		bannerUrl: `${ASSET_BASE}/roads-show/desert.png`,
		accentColor: '#eab308'
	}
] as const;

// Zero-server-cost local car catalog & speed rank matrix (matches backend internal/race/catalog.go)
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

// Percentage-based diamond bet slabs computed strictly from the user's live wallet balance.
export function computeRaceBetSlabs(availableDiamonds: number): number[] {
	const avail = Math.max(0, Math.floor(Number(availableDiamonds) || 0));
	if (avail <= 0) return [];

	const seen = new Set<number>();
	const slabs: number[] = [];
	for (const pct of RACE_BET_PERCENTS) {
		const raw = Math.floor((avail * pct) / 100);
		const amt = Math.min(avail, Math.max(1, raw));
		if (!seen.has(amt)) {
			seen.add(amt);
			slabs.push(amt);
		}
	}
	if (!seen.has(avail)) {
		slabs.push(avail);
	}
	return slabs.sort((a, b) => a - b);
}

// Divides a single selected bet total evenly across all currently selected cars.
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

// Exact linear segment-by-segment deterministic physics interpolation matching backend timings.
export function computeCarTrackProgress(
	track: RaceCarTrackTiming | undefined,
	segments: readonly RaceSegmentSpec[] | undefined,
	elapsedMs: number
): { pct: number; roadId: RaceRoadId; segmentIndex: number; finished: boolean } {
	const fallbackRoad: RaceRoadId = segments?.[0]?.road ?? 'highway';
	if (!track || !segments || segments.length < 3 || elapsedMs <= 0) {
		return { pct: 0, roadId: fallbackRoad, segmentIndex: 0, finished: false };
	}

	const p0 = segments[0].pct;
	const p1 = p0 + segments[1].pct;
	const s1 = Math.max(1, track.s1Ms);
	const s2 = Math.max(s1 + 1, track.s2Ms);
	const fin = Math.max(s2 + 1, track.finishMs);

	if (elapsedMs < s1) {
		const ratio = elapsedMs / s1;
		return { pct: ratio * p0, roadId: segments[0].road, segmentIndex: 0, finished: false };
	}
	if (elapsedMs < s2) {
		const ratio = (elapsedMs - s1) / (s2 - s1);
		return {
			pct: p0 + ratio * segments[1].pct,
			roadId: segments[1].road,
			segmentIndex: 1,
			finished: false
		};
	}
	if (elapsedMs < fin) {
		const ratio = (elapsedMs - s2) / (fin - s2);
		return {
			pct: p1 + ratio * (100 - p1),
			roadId: segments[2].road,
			segmentIndex: 2,
			finished: false
		};
	}
	return { pct: 100, roadId: segments[2].road, segmentIndex: 2, finished: true };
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

	return {
		roundId,
		roundNumber: Math.max(0, Number(r.roundNumber ?? 0)),
		winnerCarId: winCarStr,
		winnerCarName: String(r.winnerCarName ?? RACE_CAR_MAP[winCarStr].name).trim(),
		winnerTier: parseWinnerTier(r.winnerTier),
		winnerOdds: Number(r.winnerOdds ?? 0),
		segments: parseSegments(r.segments),
		participantsCount: Math.max(0, Number(r.participantsCount ?? 0)),
		totalPool: Math.max(0, Number(r.totalPool ?? 0)),
		settledAtMs: Number(r.settledAtMs ?? 0),
		results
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
	const res = await apiFetch('/games/car-race/state', {
		headers: { Authorization: `Bearer ${idToken}` }
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || `Unable to load Vibe Race (HTTP ${res.status}).`);
	}
	const parsedState = parseCarRacePublicState(data.state);
	if (!parsedState) {
		throw new Error('Invalid race state received.');
	}
	return {
		state: parsedState,
		walletBalance: Math.max(0, Number(data.walletBalance ?? 0)),
		myBets: data.myBets && typeof data.myBets === 'object' ? (data.myBets as Record<string, number>) : {},
		serverTimeMs: Number(data.serverTimeMs ?? Date.now())
	};
}

export async function tickCarRace(): Promise<CarRaceTickApiResponse> {
	const idToken = await requireIdToken();
	const res = await apiFetch('/games/car-race/tick', {
		method: 'POST',
		retryOnFailover: false,
		headers: { Authorization: `Bearer ${idToken}` }
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || 'Race sync failed.');
	}
	const parsedState = parseCarRacePublicState(data.state);
	if (!parsedState) {
		throw new Error('Invalid race state received.');
	}
	return {
		state: parsedState,
		walletBalance: Math.max(0, Number(data.walletBalance ?? 0)),
		serverTimeMs: Number(data.serverTimeMs ?? Date.now())
	};
}

export async function placeCarRaceBet(
	roundId: string,
	bets: Record<string, number>,
	roomId = ''
): Promise<CarRaceBetApiResponse> {
	const idToken = await requireIdToken();
	const res = await apiFetch('/games/car-race/bet', {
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
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || 'Could not place bet.');
	}
	return {
		ok: Boolean(data.ok),
		roundId: String(data.roundId ?? roundId),
		totalBet: Math.max(0, Number(data.totalBet ?? 0)),
		walletBalance: Math.max(0, Number(data.walletBalance ?? 0)),
		myBets: data.myBets && typeof data.myBets === 'object' ? (data.myBets as Record<string, number>) : {},
		serverTimeMs: Number(data.serverTimeMs ?? Date.now())
	};
}

export async function fetchCarRaceHistory(): Promise<CarRaceHistoryRound[]> {
	const idToken = await requireIdToken();
	const res = await apiFetch('/games/car-race/history', {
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
