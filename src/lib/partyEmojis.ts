import type { LottiePlayer } from 'lottie-web';

export interface PartyLottieEmoji {
	id: string;
	label: string;
}

export interface PartySeatReaction {
	seatKey: string;
	uid: string;
	emojiId: string;
	sessionId: string;
	createdAt: number;
}

export const PARTY_REACTION_DURATION_MS = 3500;
export const PARTY_REACTION_COOLDOWN_MS = 1500;

const EMOJI_CACHE_NAME = 'vibelive-party-emojis-v1';

export const PARTY_LOTTIE_EMOJIS: PartyLottieEmoji[] = [
	{ id: 'welcome_emoji', label: 'Welcome' },
	{ id: 'loving_emoji', label: 'Love' },
	{ id: 'laugh_emoji', label: 'Laugh' },
	{ id: 'wink', label: 'Wink' },
	{ id: 'cool_emoji', label: 'Cool' },
	{ id: 'so_cool_emoji', label: 'So Cool' },
	{ id: 'dance_emoji', label: 'Dance' },
	{ id: 'music_emoji', label: 'Music' },
	{ id: 'thanks_emoji', label: 'Thanks' },
	{ id: 'blessed_emoji', label: 'Blessed' },
	{ id: 'havedrink_emoji', label: 'Cheers' },
	{ id: 'giftme_emoji', label: 'Gift Me' },
	{ id: 'left_flying_kiss', label: 'Kiss L' },
	{ id: 'right_flying_kiss', label: 'Kiss R' },
	{ id: 'thuglyf_emoji', label: 'Thug Life' },
	{ id: 'greedy_emoji', label: 'Greedy' },
	{ id: 'dont_care_emoji', label: "Don't Care" },
	{ id: 'nope_emoji', label: 'Nope' },
	{ id: 'speechless_emoji', label: 'Speechless' },
	{ id: 'sleep', label: 'Sleep' },
	{ id: 'crying_emoji', label: 'Cry' },
	{ id: 'angry_emoji', label: 'Angry' },
	{ id: 'fighting_emoji', label: 'Fight' }
];

const VALID_EMOJI_IDS = new Set(PARTY_LOTTIE_EMOJIS.map((item) => item.id));

// Bundles all 23 JSON files directly into static app assets (included in APK via cap sync)
// without bloating the main JS bundle.
const emojiAssetUrls = import.meta.glob('./assets/emoji/*.json', {
	query: '?url',
	import: 'default',
	eager: true
}) as Record<string, string>;

const parsedCache = new Map<string, Promise<Record<string, unknown> | null>>();
let lottieModulePromise: Promise<LottiePlayer> | null = null;
let preloadStarted = false;

export function isValidPartyEmojiId(id: string): boolean {
	return VALID_EMOJI_IDS.has(id);
}

export function loadLottieModule(): Promise<LottiePlayer> {
	if (!lottieModulePromise) {
		lottieModulePromise = import('lottie-web').then((mod) => (mod.default ?? mod) as LottiePlayer);
	}
	return lottieModulePromise;
}

function getEmojiAssetUrl(emojiId: string): string | null {
	const path = `./assets/emoji/${emojiId}.json`;
	return emojiAssetUrls[path] ?? null;
}

function cloneAnimationData(data: Record<string, unknown>): Record<string, unknown> {
	if (typeof structuredClone === 'function') {
		try {
			return structuredClone(data);
		} catch {
			// Fallback below
		}
	}
	return JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
}

async function fetchEmojiJsonWithCache(url: string): Promise<Record<string, unknown> | null> {
	try {
		if (typeof caches !== 'undefined') {
			const cache = await caches.open(EMOJI_CACHE_NAME);
			const cachedRes = await cache.match(url);
			if (cachedRes) {
				return (await cachedRes.json()) as Record<string, unknown>;
			}

			const netRes = await fetch(url);
			if (!netRes.ok) return null;
			await cache.put(url, netRes.clone()).catch(() => {});
			return (await netRes.json()) as Record<string, unknown>;
		}
	} catch {
		// Fall through to direct fetch if CacheStorage is restricted
	}

	try {
		const res = await fetch(url);
		if (!res.ok) return null;
		return (await res.json()) as Record<string, unknown>;
	} catch {
		return null;
	}
}

export async function loadPartyEmojiData(emojiId: string): Promise<Record<string, unknown> | null> {
	if (!VALID_EMOJI_IDS.has(emojiId)) return null;

	const url = getEmojiAssetUrl(emojiId);
	if (!url) return null;

	let cached = parsedCache.get(emojiId);
	if (!cached) {
		cached = fetchEmojiJsonWithCache(url).then((data) => {
			if (!data) {
				parsedCache.delete(emojiId);
			}
			return data;
		});
		parsedCache.set(emojiId, cached);
	}

	const raw = await cached;
	if (!raw) return null;
	return cloneAnimationData(raw);
}

export async function preloadPartyEmojis(): Promise<void> {
	if (typeof window === 'undefined' || preloadStarted) return;
	preloadStarted = true;

	// Clean up older cache versions if any
	if (typeof caches !== 'undefined') {
		void caches
			.keys()
			.then((keys) =>
				Promise.all(
					keys
						.filter((k) => k.startsWith('vibelive-party-emojis-') && k !== EMOJI_CACHE_NAME)
						.map((k) => caches.delete(k))
				)
			)
			.catch(() => {});
	}

	// Warm lottie-web module + all 23 bundled emojis in small non-blocking batches
	void loadLottieModule().catch(() => {});

	const batchSize = 4;
	for (let i = 0; i < PARTY_LOTTIE_EMOJIS.length; i += batchSize) {
		const slice = PARTY_LOTTIE_EMOJIS.slice(i, i + batchSize);
		await Promise.all(
			slice.map(async (item) => {
				const url = getEmojiAssetUrl(item.id);
				if (!url) return;
				if (!parsedCache.has(item.id)) {
					const promise = fetchEmojiJsonWithCache(url).then((data) => {
						if (!data) parsedCache.delete(item.id);
						return data;
					});
					parsedCache.set(item.id, promise);
					await promise;
				}
			})
		);
	}
}
