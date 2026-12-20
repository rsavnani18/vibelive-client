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

const emojiModules = import.meta.glob('./assets/emoji/*.json') as Record<
	string,
	() => Promise<{ default?: Record<string, unknown> } | Record<string, unknown>>
>;

const parsedCache = new Map<string, Promise<Record<string, unknown> | null>>();

export function isValidPartyEmojiId(id: string): boolean {
	return VALID_EMOJI_IDS.has(id);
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

export async function loadPartyEmojiData(emojiId: string): Promise<Record<string, unknown> | null> {
	if (!VALID_EMOJI_IDS.has(emojiId)) return null;

	const path = `./assets/emoji/${emojiId}.json`;
	const loader = emojiModules[path];
	if (!loader) return null;

	let cached = parsedCache.get(emojiId);
	if (!cached) {
		cached = loader()
			.then((mod) => {
				if (mod && typeof mod === 'object' && 'default' in mod && mod.default) {
					return mod.default as Record<string, unknown>;
				}
				return (mod as Record<string, unknown>) ?? null;
			})
			.catch(() => null);
		parsedCache.set(emojiId, cached);
	}

	const raw = await cached;
	if (!raw) return null;
	return cloneAnimationData(raw);
}
