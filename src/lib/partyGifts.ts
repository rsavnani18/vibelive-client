import { apiFetch } from '#lib/apiConfig';
import { auth } from '#lib/firebase';
import { safeHttpsUrl } from '#lib/party';

export interface PartyGiftCatalogItem {
	id: string;
	name: string;
	format: 'svga' | 'mp4';
	thumbUrl: string;
	mediaUrl: string;
	soundUrl?: string;
	diamonds: number;
	opacity: number;
	blendMode: 'normal' | 'screen';
	fit: 'cover' | 'contain';
}

export interface PartyGiftEvent {
	id: string;
	eventId: string;
	sessionId: string;
	giftId: string;
	giftName: string;
	format: 'svga' | 'mp4';
	thumbUrl: string;
	mediaUrl: string;
	soundUrl?: string;
	diamonds: number;
	totalDiamonds: number;
	opacity: number;
	blendMode: 'normal' | 'screen';
	fit: 'cover' | 'contain';
	senderUid: string;
	senderName: string;
	senderAvatarUrl: string;
	recipientUids: string[];
	recipientNames: string[];
	recipientCount: number;
	createdAt: number;
}

export interface GiftCatalogResponse {
	gifts: PartyGiftCatalogItem[];
	walletBalance: number;
}

export interface SendPartyGiftResponse {
	ok: boolean;
	eventId: string;
	giftId: string;
	giftName: string;
	totalCost: number;
	walletBalance: number;
	richLevel: number;
	recipientUids: string[];
	recipientNames: string[];
	serverTimeMs: number;
}

const GIFT_MEDIA_CACHE_NAME = 'vibelive-party-gifts-v1';

export function formatDiamonds(amount: number): string {
	return Math.max(0, Math.floor(amount || 0)).toLocaleString('en-IN');
}

export function formatCompactGiftCount(count: number): string {
	const n = Math.max(0, Math.floor(count || 0));
	if (n < 1000) return String(n);
	if (n < 1_000_000) {
		const k = n / 1000;
		return `${Number.isInteger(k) ? k : k.toFixed(1).replace(/\.0$/, '')}K`;
	}
	const m = n / 1_000_000;
	return `${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '')}M`;
}

export function parsePartyGiftEvent(id: string, raw: unknown): PartyGiftEvent | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;

	const giftId = typeof r.giftId === 'string' ? r.giftId.trim() : '';
	const giftName = typeof r.giftName === 'string' ? r.giftName.trim() : '';
	const mediaUrl = safeHttpsUrl(typeof r.mediaUrl === 'string' ? r.mediaUrl : '');
	if (!giftId || !giftName || !mediaUrl) return null;

	const format: 'svga' | 'mp4' = r.format === 'mp4' ? 'mp4' : 'svga';
	const blendMode: 'normal' | 'screen' = r.blendMode === 'screen' ? 'screen' : 'normal';
	const fit: 'cover' | 'contain' = r.fit === 'cover' ? 'cover' : 'contain';
	const rawOpacity = Number(r.opacity);
	const opacity =
		Number.isFinite(rawOpacity) && rawOpacity > 0 && rawOpacity <= 1 ? rawOpacity : 1;

	const recipientUids = Array.isArray(r.recipientUids)
		? r.recipientUids.map((u) => String(u || '').trim()).filter(Boolean)
		: [];

	const recipientNames = Array.isArray(r.recipientNames)
		? r.recipientNames.map((n) => String(n || '').trim()).filter(Boolean)
		: [];

	return {
		id,
		eventId: typeof r.eventId === 'string' && r.eventId.trim() ? r.eventId.trim() : id,
		sessionId: typeof r.sessionId === 'string' ? r.sessionId.trim() : '',
		giftId,
		giftName,
		format,
		thumbUrl: safeHttpsUrl(typeof r.thumbUrl === 'string' ? r.thumbUrl : ''),
		mediaUrl,
		soundUrl: safeHttpsUrl(typeof r.soundUrl === 'string' ? r.soundUrl : '') || undefined,
		diamonds: Math.max(0, Number(r.diamonds ?? 0)),
		totalDiamonds: Math.max(0, Number(r.totalDiamonds ?? 0)),
		opacity,
		blendMode,
		fit,
		senderUid: typeof r.senderUid === 'string' ? r.senderUid.trim() : '',
		senderName:
			typeof r.senderName === 'string' && r.senderName.trim() ? r.senderName.trim() : 'User',
		senderAvatarUrl: safeHttpsUrl(typeof r.senderAvatarUrl === 'string' ? r.senderAvatarUrl : ''),
		recipientUids,
		recipientNames,
		recipientCount: Math.max(
			1,
			Number(r.recipientCount ?? (recipientUids.length || recipientNames.length || 1))
		),
		createdAt: Number(r.createdAt ?? 0)
	};
}

export async function fetchPartyGiftCatalog(): Promise<GiftCatalogResponse> {
	const currentUser = auth.currentUser;
	if (!currentUser) {
		throw new Error('Please sign in again.');
	}
	const idToken = await currentUser.getIdToken();
	const res = await apiFetch('/gifts/catalog', {
		headers: { Authorization: `Bearer ${idToken}` }
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || 'Could not load gifts.');
	}

	const rawList = Array.isArray(data.gifts) ? data.gifts : [];
	const gifts: PartyGiftCatalogItem[] = rawList
		.filter((item: unknown): item is Record<string, unknown> =>
			Boolean(item && typeof item === 'object')
		)
		.map((g: Record<string, unknown>) => ({
			id: String(g.id || '').trim(),
			name: String(g.name || '').trim(),
			format: (g.format === 'mp4' ? 'mp4' : 'svga') as 'svga' | 'mp4',
			thumbUrl: safeHttpsUrl(String(g.thumbUrl || '')),
			mediaUrl: safeHttpsUrl(String(g.mediaUrl || '')),
			soundUrl: safeHttpsUrl(String(g.soundUrl || '')) || undefined,
			diamonds: Math.max(0, Number(g.diamonds ?? 0)),
			opacity:
				Number.isFinite(Number(g.opacity)) && Number(g.opacity) > 0 && Number(g.opacity) <= 1
					? Number(g.opacity)
					: 1,
			blendMode: (g.blendMode === 'screen' ? 'screen' : 'normal') as 'normal' | 'screen',
			fit: (g.fit === 'cover' ? 'cover' : 'contain') as 'cover' | 'contain'
		}))
		.filter((g: PartyGiftCatalogItem) => Boolean(g.id && g.name && g.mediaUrl));

	return {
		gifts,
		walletBalance: Math.max(0, Number(data.walletBalance ?? 0))
	};
}

function createGiftRequestId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
	}
	return `g_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function sendPartyGiftRequest(
	roomId: string,
	giftId: string,
	recipientUids: string[]
): Promise<SendPartyGiftResponse> {
	const currentUser = auth.currentUser;
	if (!currentUser) {
		throw new Error('Please sign in again.');
	}
	const idToken = await currentUser.getIdToken();
	const res = await apiFetch('/party/gift/send', {
		method: 'POST',
		retryOnFailover: false,
		headers: {
			'Content-Type': 'application/json',
			Authorization: `Bearer ${idToken}`
		},
		body: JSON.stringify({
			roomId,
			giftId,
			recipientUids,
			requestId: createGiftRequestId()
		})
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || 'Failed to send gift.');
	}
	return data as SendPartyGiftResponse;
}

export async function resolveCachedGiftMediaUrl(
	cdnUrl: string
): Promise<{ url: string; revoke: () => void }> {
	const noop = () => {};
	if (!cdnUrl || typeof window === 'undefined') {
		return { url: cdnUrl, revoke: noop };
	}

	try {
		if (typeof caches !== 'undefined') {
			const cache = await caches.open(GIFT_MEDIA_CACHE_NAME);
			let response = await cache.match(cdnUrl);
			if (!response) {
				const netRes = await fetch(cdnUrl, { mode: 'cors' });
				if (netRes.ok) {
					await cache.put(cdnUrl, netRes.clone()).catch(() => {});
					response = netRes;
				}
			}
			if (response) {
				const blob = await response.blob();
				if (blob.size > 0) {
					const objUrl = URL.createObjectURL(blob);
					return {
						url: objUrl,
						revoke: () => {
							try {
								URL.revokeObjectURL(objUrl);
							} catch {
								// Ignore
							}
						}
					};
				}
			}
		}
	} catch {
		// Fall back to direct CDN URL
	}

	return { url: cdnUrl, revoke: noop };
}
