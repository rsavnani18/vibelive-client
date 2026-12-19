import { apiFetch, ensureImageKitPublicKey, getCurrentApiBaseUrl } from '#lib/apiConfig';
import { auth } from '#lib/firebase';

export const PARTY_SOFA_SRC = '/sofa.webp';
export const PARTY_ADMIN_SOFA_SRC = '/sofa-admin.webp';
export const PARTY_THUMBNAIL_SIZE = 720;
export const PARTY_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
// Matches Go backend: PartyHeartbeatStaleAfter (120s) + PartyOwnerOfflineGrace (90s)
export const PARTY_STALE_AFTER_MS = (120 + 90) * 1000;
export const PARTY_OWNER_GRACE_MS = 90 * 1000;
export const PARTY_HEARTBEAT_INTERVAL_MS = 30 * 1000;
export const PARTY_MAX_CHAT_LENGTH = 220;
export const PARTY_CHAT_COOLDOWN_MS = 900;

export type PartyImageExt = 'webp' | 'jpg' | 'png' | 'gif' | 'bmp' | 'heic' | 'avif';

export interface PartySeatedAvatar {
	seatNumber: number;
	uid: string;
	avatarUrl: string;
	isOwner: boolean;
}

export interface PartyRoom {
	roomId: string;
	ownerUid: string;
	ownerUserId: string;
	ownerUsername: string;
	ownerAvatarUrl: string;
	ownerGender: string;
	ownerRichLevel: number;
	ownerCharmLevel: number;
	thumbnailUrl: string;
	seatLayout: 6 | 9;
	isActive: boolean;
	sessionId: string;
	zegoAppId: number;
	memberCount: number;
	seatedCount: number;
	seatedAvatars: PartySeatedAvatar[];
	activityScore: number;
	seatEventCount: number;
	gameEventCount: number;
	hasActiveGame: boolean;
	giftCoinsTotal: number;
	giftEventCount: number;
	lastActivityAtMs: number;
	startedAtMs: number;
	endedAtMs: number;
	lastHeartbeatAtMs: number;
	createdAtMs: number;
	updatedAtMs: number;
}

export interface PartyZegoCredentials {
	appId: number;
	token: string;
	userId: string;
	roomId: string;
}

export interface PendingPartyHandoff {
	room: PartyRoom;
	zego: PartyZegoCredentials;
	serverTimeMs: number;
	resumed: boolean;
	storedAt: number;
}

export interface PartyRTMeta {
	roomId: string;
	ownerUid: string;
	ownerUserId: string;
	ownerUsername: string;
	ownerAvatarUrl: string;
	thumbnailUrl: string;
	seatLayout: 6 | 9;
	zegoAppId: number;
	isActive: boolean;
	sessionId: string;
	startedAt: number;
	endedAt: number;
	lastHeartbeatAt: number;
}

export interface PartyOwnerStatus {
	online: boolean;
	lastSeen: number;
	offlineAt: number;
	sessionId: string;
}

export interface PartyProfileSnapshot {
	uid: string;
	userId: string;
	username: string;
	avatarUrl: string;
	gender: string;
	richLevel: number;
	charmLevel: number;
	sessionId: string;
	updatedAt: number;
}

export interface PartySeatState {
	seatNumber: number;
	uid: string;
	userId: string;
	username: string;
	avatarUrl: string;
	gender: string;
	richLevel: number;
	charmLevel: number;
	isOwner: boolean;
	muted: boolean;
	mutedByOwner: boolean;
	locked: boolean;
	giftCount: number;
	joinedAt: number;
}

export interface PartyPresenceState {
	uid: string;
	userId: string;
	username: string;
	avatarUrl: string;
	gender: string;
	richLevel: number;
	charmLevel: number;
	role: 'owner' | 'speaker' | 'audience';
	onlineAt: number;
}

export interface PartyChatMessage {
	id: string;
	type: 'admin' | 'text' | 'system' | 'gift' | 'game';
	sessionId: string;
	senderUid: string;
	senderUserId: string;
	senderName: string;
	senderRichLevel: number;
	text: string;
	giftName?: string;
	giftCount?: number;
	giftCoins?: number;
	targetName?: string;
	gameName?: string;
	winCoins?: number;
	createdAt: number;
}

export interface PartyMiniTarget {
	uid: string;
	userId: string;
	username: string;
	avatarUrl: string;
	gender: string;
	richLevel: number;
	charmLevel: number;
	isOwner: boolean;
	seatNumber: number | null;
}

let pendingHandoff: PendingPartyHandoff | null = null;

export function setPendingPartyHandoff(data: Omit<PendingPartyHandoff, 'storedAt'>) {
	pendingHandoff = { ...data, storedAt: Date.now() };
}

export function consumePendingPartyHandoff(roomId: string): PendingPartyHandoff | null {
	if (!pendingHandoff) return null;
	const current = pendingHandoff;
	pendingHandoff = null;
	if (current.room.roomId !== roomId) return null;
	if (Date.now() - current.storedAt > 60_000) return null;
	return current;
}

export function toEpochMs(value: unknown): number {
	if (!value) return 0;
	if (typeof value === 'number') {
		return Number.isFinite(value) ? value : 0;
	}
	if (typeof value === 'string') {
		const parsed = Date.parse(value);
		return Number.isNaN(parsed) ? 0 : parsed;
	}
	if (value instanceof Date) {
		return value.getTime();
	}
	if (typeof value === 'object') {
		const obj = value as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
		if (typeof obj.toMillis === 'function') {
			return obj.toMillis();
		}
		if (typeof obj.seconds === 'number') {
			const nanos = typeof obj.nanoseconds === 'number' ? obj.nanoseconds : 0;
			return obj.seconds * 1000 + Math.floor(nanos / 1_000_000);
		}
	}
	return 0;
}

function asSafeNumber(value: unknown, fallback = 0): number {
	const num = Number(value);
	return Number.isFinite(num) ? num : fallback;
}

function asSafeString(value: unknown, fallback = ''): string {
	return typeof value === 'string' ? value.trim() : fallback;
}

export function safeHttpsUrl(raw: string): string {
	const cleaned = raw.trim();
	return cleaned.startsWith('https://') ? cleaned : '';
}

export function parsePartyRoom(docId: string, raw: Record<string, unknown>): PartyRoom {
	const layoutRaw = asSafeNumber(raw.seatLayout, 6);
	const seatLayout: 6 | 9 = layoutRaw === 9 ? 9 : 6;

	const rawSeats = Array.isArray(raw.seatedAvatars) ? raw.seatedAvatars : [];
	const seatedAvatars: PartySeatedAvatar[] = rawSeats
		.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
		.map((item) => ({
			seatNumber: asSafeNumber(item.seatNumber, 0),
			uid: asSafeString(item.uid),
			avatarUrl: safeHttpsUrl(asSafeString(item.avatarUrl)),
			isOwner: Boolean(item.isOwner)
		}))
		.filter((seat) => seat.uid !== '' && seat.seatNumber >= 1)
		.sort((a, b) => a.seatNumber - b.seatNumber);

	const startedAtMs = toEpochMs(raw.startedAt);
	const updatedAtMs = toEpochMs(raw.updatedAt);
	const lastActivityAtMs = toEpochMs(raw.lastActivityAt) || startedAtMs || updatedAtMs;

	return {
		roomId: asSafeString(raw.roomId, docId),
		ownerUid: asSafeString(raw.ownerUid),
		ownerUserId: asSafeString(raw.ownerUserId),
		ownerUsername: asSafeString(raw.ownerUsername, 'Host'),
		ownerAvatarUrl: safeHttpsUrl(asSafeString(raw.ownerAvatarUrl)),
		ownerGender: asSafeString(raw.ownerGender).toLowerCase(),
		ownerRichLevel: asSafeNumber(raw.ownerRichLevel, 0),
		ownerCharmLevel: asSafeNumber(raw.ownerCharmLevel, 0),
		thumbnailUrl: safeHttpsUrl(asSafeString(raw.thumbnailUrl)),
		seatLayout,
		isActive: Boolean(raw.isActive),
		sessionId: asSafeString(raw.sessionId),
		zegoAppId: asSafeNumber(raw.zegoAppId, 0),
		memberCount: Math.max(1, asSafeNumber(raw.memberCount, 1)),
		seatedCount: Math.max(0, asSafeNumber(raw.seatedCount, seatedAvatars.length)),
		seatedAvatars,
		activityScore: Math.max(0, asSafeNumber(raw.activityScore, 0)),
		seatEventCount: Math.max(0, asSafeNumber(raw.seatEventCount, 0)),
		gameEventCount: Math.max(0, asSafeNumber(raw.gameEventCount, 0)),
		hasActiveGame: Boolean(raw.hasActiveGame),
		giftCoinsTotal: Math.max(0, asSafeNumber(raw.giftCoinsTotal, 0)),
		giftEventCount: Math.max(0, asSafeNumber(raw.giftEventCount, 0)),
		lastActivityAtMs,
		startedAtMs,
		endedAtMs: toEpochMs(raw.endedAt),
		lastHeartbeatAtMs: toEpochMs(raw.lastHeartbeatAt),
		createdAtMs: toEpochMs(raw.createdAt),
		updatedAtMs
	};
}

export function createEmptySeatState(seatNumber: number): PartySeatState {
	return {
		seatNumber,
		uid: '',
		userId: '',
		username: '',
		avatarUrl: '',
		gender: '',
		richLevel: 0,
		charmLevel: 0,
		isOwner: false,
		muted: false,
		mutedByOwner: false,
		locked: false,
		giftCount: 0,
		joinedAt: 0
	};
}

export function parsePartySeat(seatNumber: number, raw: unknown): PartySeatState {
	if (!raw || typeof raw !== 'object') {
		return createEmptySeatState(seatNumber);
	}
	const r = raw as Record<string, unknown>;
	return {
		seatNumber: asSafeNumber(r.seatNumber, seatNumber) || seatNumber,
		uid: asSafeString(r.uid),
		userId: asSafeString(r.userId),
		username: asSafeString(r.username),
		avatarUrl: safeHttpsUrl(asSafeString(r.avatarUrl)),
		gender: asSafeString(r.gender).toLowerCase(),
		richLevel: Math.max(0, asSafeNumber(r.richLevel, 0)),
		charmLevel: Math.max(0, asSafeNumber(r.charmLevel, 0)),
		isOwner: Boolean(r.isOwner),
		muted: Boolean(r.muted),
		mutedByOwner: Boolean(r.mutedByOwner),
		locked: Boolean(r.locked),
		giftCount: Math.max(0, asSafeNumber(r.giftCount, 0)),
		joinedAt: asSafeNumber(r.joinedAt, 0)
	};
}

export function parsePartyPresence(uidKey: string, raw: unknown): PartyPresenceState | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	const uid = asSafeString(r.uid, uidKey);
	if (!uid) return null;
	const roleRaw = asSafeString(r.role, 'audience');
	const role: 'owner' | 'speaker' | 'audience' =
		roleRaw === 'owner' || roleRaw === 'speaker' ? roleRaw : 'audience';
	return {
		uid,
		userId: asSafeString(r.userId),
		username: asSafeString(r.username, 'User'),
		avatarUrl: safeHttpsUrl(asSafeString(r.avatarUrl)),
		gender: asSafeString(r.gender).toLowerCase(),
		richLevel: Math.max(0, asSafeNumber(r.richLevel, 0)),
		charmLevel: Math.max(0, asSafeNumber(r.charmLevel, 0)),
		role,
		onlineAt: asSafeNumber(r.onlineAt, 0)
	};
}

export function parsePartyChatMessage(id: string, raw: unknown): PartyChatMessage | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	const text = asSafeString(r.text);
	if (!text) return null;

	const typeRaw = asSafeString(r.type, 'text');
	const type: PartyChatMessage['type'] =
		typeRaw === 'gift' || typeRaw === 'game' || typeRaw === 'system' || typeRaw === 'admin'
			? typeRaw
			: 'text';

	return {
		id,
		type,
		sessionId: asSafeString(r.sessionId),
		senderUid: asSafeString(r.senderUid),
		senderUserId: asSafeString(r.senderUserId),
		senderName: asSafeString(r.senderName, 'User'),
		senderRichLevel: Math.max(0, asSafeNumber(r.senderRichLevel, 0)),
		text,
		giftName: asSafeString(r.giftName) || undefined,
		giftCount: r.giftCount !== undefined ? asSafeNumber(r.giftCount, 0) : undefined,
		giftCoins: r.giftCoins !== undefined ? asSafeNumber(r.giftCoins, 0) : undefined,
		targetName: asSafeString(r.targetName) || undefined,
		gameName: asSafeString(r.gameName) || undefined,
		winCoins: r.winCoins !== undefined ? asSafeNumber(r.winCoins, 0) : undefined,
		createdAt: asSafeNumber(r.createdAt, 0)
	};
}

export function sanitizePartyChatText(raw: string): string {
	const cleaned = Array.from(raw)
		.filter((ch) => {
			const code = ch.codePointAt(0) ?? 0;
			if (code < 0x20 || code === 0x7f) return false;
			if (code >= 0x202a && code <= 0x202e) return false;
			if (code >= 0x2066 && code <= 0x2069) return false;
			return true;
		})
		.join('')
		.trim();

	return cleaned.length > PARTY_MAX_CHAT_LENGTH
		? cleaned.slice(0, PARTY_MAX_CHAT_LENGTH).trim()
		: cleaned;
}

export function isPartyRoomStaleClient(room: PartyRoom, nowMs = Date.now()): boolean {
	if (!room.isActive) return true;
	const refMs =
		room.lastHeartbeatAtMs || room.startedAtMs || room.updatedAtMs || room.createdAtMs || 0;
	if (refMs <= 0) return true;
	return nowMs - refMs > PARTY_STALE_AFTER_MS;
}

function getPopularTier(room: PartyRoom): number {
	const hasSeatChurn = room.seatEventCount > 0;
	const hasGame = room.hasActiveGame || room.gameEventCount > 0;
	const hasGift = room.giftCoinsTotal > 0 || room.giftEventCount > 0;
	const activeSignalCount = Number(hasSeatChurn) + Number(hasGame) + Number(hasGift);

	if (activeSignalCount >= 2 || hasSeatChurn) return 4;
	if (hasGame) return 3;
	if (hasGift) return 2;
	return 1;
}

export function sortPopularPartyRooms(rooms: PartyRoom[]): PartyRoom[] {
	const copy = [...rooms];
	if (copy.length <= 4) {
		return copy.sort(
			(a, b) => b.lastActivityAtMs - a.lastActivityAtMs || b.startedAtMs - a.startedAtMs
		);
	}

	return copy.sort((a, b) => {
		const tierDiff = getPopularTier(b) - getPopularTier(a);
		if (tierDiff !== 0) return tierDiff;

		const tier = getPopularTier(a);
		if (tier === 4) {
			if (b.activityScore !== a.activityScore) return b.activityScore - a.activityScore;
		} else if (tier === 3) {
			if (b.hasActiveGame !== a.hasActiveGame) return b.hasActiveGame ? 1 : -1;
			if (b.gameEventCount !== a.gameEventCount) return b.gameEventCount - a.gameEventCount;
		} else if (tier === 2) {
			if (b.giftCoinsTotal !== a.giftCoinsTotal) return b.giftCoinsTotal - a.giftCoinsTotal;
			if (b.giftEventCount !== a.giftEventCount) return b.giftEventCount - a.giftEventCount;
		}

		return b.lastActivityAtMs - a.lastActivityAtMs || b.startedAtMs - a.startedAtMs;
	});
}

export function sortNearbyPartyRooms(rooms: PartyRoom[], orderedRoomIds: string[]): PartyRoom[] {
	if (orderedRoomIds.length === 0) {
		return [...rooms].sort(
			(a, b) => b.lastActivityAtMs - a.lastActivityAtMs || b.startedAtMs - a.startedAtMs
		);
	}

	const rankMap = new Map<string, number>();
	orderedRoomIds.forEach((id, idx) => {
		rankMap.set(id, idx);
	});

	return [...rooms].sort((a, b) => {
		const rankA = rankMap.get(a.roomId);
		const rankB = rankMap.get(b.roomId);
		if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
		if (rankA !== undefined) return -1;
		if (rankB !== undefined) return 1;
		return b.lastActivityAtMs - a.lastActivityAtMs || b.startedAtMs - a.startedAtMs;
	});
}

export function getGuestSeatedAvatars(room: PartyRoom): PartySeatedAvatar[] {
	return room.seatedAvatars.filter(
		(seat) => !seat.isOwner && seat.uid !== room.ownerUid && seat.avatarUrl !== ''
	);
}

export function isValidPartyImageFile(file: File): boolean {
	if (file.type && file.type.startsWith('image/')) return true;
	if (!file.type && file.size > 0) return true;
	return /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.name || '');
}

function describeError(err: unknown): string {
	if (err instanceof DOMException) {
		return err.message ? `${err.name}: ${err.message}` : err.name;
	}
	if (err instanceof Error) {
		return err.message ? `${err.name}: ${err.message}` : err.name;
	}
	return String(err || 'Unknown error');
}

function sniffImageSignature(bytes: Uint8Array): { mime: string; ext: PartyImageExt } | null {
	if (bytes.length < 12) return null;

	// JPEG
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
		return { mime: 'image/jpeg', ext: 'jpg' };
	}
	// PNG
	if (
		bytes[0] === 0x89 &&
		bytes[1] === 0x50 &&
		bytes[2] === 0x4e &&
		bytes[3] === 0x47 &&
		bytes[4] === 0x0d &&
		bytes[5] === 0x0a &&
		bytes[6] === 0x1a &&
		bytes[7] === 0x0a
	) {
		return { mime: 'image/png', ext: 'png' };
	}
	// GIF
	if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
		return { mime: 'image/gif', ext: 'gif' };
	}
	// BMP
	if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
		return { mime: 'image/bmp', ext: 'bmp' };
	}
	// WebP (RIFF....WEBP)
	if (
		bytes[0] === 0x52 &&
		bytes[1] === 0x49 &&
		bytes[2] === 0x46 &&
		bytes[3] === 0x46 &&
		bytes[8] === 0x57 &&
		bytes[9] === 0x45 &&
		bytes[10] === 0x42 &&
		bytes[11] === 0x50
	) {
		return { mime: 'image/webp', ext: 'webp' };
	}
	// ISOBMFF (HEIC / HEIF / AVIF)
	if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
		const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
		if (brand === 'avif' || brand === 'avis') {
			return { mime: 'image/avif', ext: 'avif' };
		}
		if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) {
			return { mime: 'image/heic', ext: 'heic' };
		}
	}
	return null;
}

function canvasToBlob(
	canvas: HTMLCanvasElement,
	mime: string,
	quality: number
): Promise<Blob | null> {
	return new Promise((resolve) => {
		try {
			canvas.toBlob((blob) => resolve(blob), mime, quality);
		} catch {
			resolve(null);
		}
	});
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const el = new Image();
		el.onload = () => resolve(el);
		el.onerror = () => reject(new Error('Image element decode failed.'));
		el.src = src;
	});
}

function blobToDataUrl(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
				resolve(reader.result);
			} else {
				reject(new Error('Failed to read file as data URL.'));
			}
		};
		reader.onerror = () => reject(reader.error || new Error('FileReader dataURL error.'));
		reader.readAsDataURL(blob);
	});
}

function readViaFileReaderBuffer(blob: Blob): Promise<ArrayBuffer> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			if (reader.result instanceof ArrayBuffer) {
				resolve(reader.result);
			} else {
				reject(new Error('FileReader returned non-buffer result.'));
			}
		};
		reader.onerror = () => reject(reader.error || new Error('FileReader arrayBuffer error.'));
		reader.readAsArrayBuffer(blob);
	});
}

async function readViaStreamBuffer(blob: Blob): Promise<ArrayBuffer> {
	if (typeof blob.stream !== 'function') {
		throw new Error('Blob.stream not supported.');
	}
	const reader = blob.stream().getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (value && value.byteLength > 0) {
				chunks.push(value);
				total += value.byteLength;
			}
		}
	} finally {
		reader.releaseLock();
	}

	const buffer = new ArrayBuffer(total);
	const merged = new Uint8Array(buffer);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return buffer;
}

async function readBlobBytesWithFallbacks(
	blob: Blob
): Promise<{ buffer: ArrayBuffer | null; lastErr: string }> {
	let lastErr = '';

	const tryReadAll = async (): Promise<ArrayBuffer | null> => {
		try {
			return await readViaFileReaderBuffer(blob);
		} catch (err) {
			lastErr = describeError(err);
		}

		try {
			return await blob.arrayBuffer();
		} catch (err) {
			lastErr = describeError(err);
		}

		try {
			return await new Response(blob).arrayBuffer();
		} catch (err) {
			lastErr = describeError(err);
		}

		try {
			return await readViaStreamBuffer(blob);
		} catch (err) {
			lastErr = describeError(err);
		}

		return null;
	};

	const firstAttempt = await tryReadAll();
	if (firstAttempt) {
		return { buffer: firstAttempt, lastErr: '' };
	}

	await new Promise((resolve) => setTimeout(resolve, 180));
	const secondAttempt = await tryReadAll();
	return { buffer: secondAttempt, lastErr };
}

async function drawSquareToBlob(
	source: CanvasImageSource,
	w: number,
	h: number
): Promise<{ blob: Blob; ext: 'webp' | 'jpg' }> {
	if (!w || !h) {
		throw new Error('Invalid image dimensions.');
	}

	const side = Math.min(w, h);
	const sx = Math.floor((w - side) / 2);
	const sy = Math.floor((h - side) / 2);

	const canvas = document.createElement('canvas');
	canvas.width = PARTY_THUMBNAIL_SIZE;
	canvas.height = PARTY_THUMBNAIL_SIZE;

	const ctx = canvas.getContext('2d');
	if (!ctx) {
		throw new Error('Image processor unavailable.');
	}

	ctx.drawImage(source, sx, sy, side, side, 0, 0, PARTY_THUMBNAIL_SIZE, PARTY_THUMBNAIL_SIZE);

	const webpBlob = await canvasToBlob(canvas, 'image/webp', 0.86);
	if (webpBlob && webpBlob.size > 0 && webpBlob.type === 'image/webp') {
		return { blob: webpBlob, ext: 'webp' };
	}

	const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.88);
	if (jpgBlob && jpgBlob.size > 0) {
		return { blob: jpgBlob, ext: 'jpg' };
	}

	throw new Error('Failed to optimize thumbnail.');
}

async function tryDecodeAndCompressBlob(
	blob: Blob
): Promise<{ blob: Blob; ext: 'webp' | 'jpg' } | null> {
	if (typeof createImageBitmap === 'function') {
		let bitmap: ImageBitmap | null = null;
		try {
			try {
				bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
			} catch {
				bitmap = await createImageBitmap(blob);
			}
			return await drawSquareToBlob(bitmap, bitmap.width, bitmap.height);
		} catch {
			// Fall through to data URL / object URL
		} finally {
			bitmap?.close();
		}
	}

	try {
		const dataUrl = await blobToDataUrl(blob);
		const img = await loadImageElement(dataUrl);
		return await drawSquareToBlob(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
	} catch {
		// Fall through to object URL
	}

	let objectUrl: string | null = null;
	try {
		objectUrl = URL.createObjectURL(blob);
		const img = await loadImageElement(objectUrl);
		return await drawSquareToBlob(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
	} catch {
		return null;
	} finally {
		if (objectUrl) {
			URL.revokeObjectURL(objectUrl);
		}
	}
}

export async function compressPartyThumbnailFile(
	source: File | string
): Promise<{ blob: Blob; ext: PartyImageExt; needsCdnTransform?: boolean }> {
	if (typeof source === 'string') {
		const img = await loadImageElement(source);
		return await drawSquareToBlob(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
	}

	if (source.size === 0) {
		throw new Error('Selected image file is empty. Please choose another photo.');
	}

	const { buffer, lastErr } = await readBlobBytesWithFallbacks(source);

	if (!buffer) {
		const directCompressed = await tryDecodeAndCompressBlob(source);
		if (directCompressed) {
			return directCompressed;
		}

		const meta = `${source.name || 'unnamed'} | ${source.size}B | ${source.type || 'no-type'}`;
		const reason = lastErr ? ` [${lastErr}]` : '';
		throw new Error(
			`Browser could not read this photo (${meta})${reason}. Tap "Choose from Files" below.`
		);
	}

	if (buffer.byteLength === 0) {
		throw new Error('Selected image file is empty. Please choose another photo.');
	}

	const bytes = new Uint8Array(buffer);
	const sniffed = sniffImageSignature(bytes);
	const mime =
		sniffed?.mime ||
		(source.type && source.type.startsWith('image/') ? source.type : 'application/octet-stream');
	const safeBlob = new Blob([buffer], { type: mime });

	const compressed = await tryDecodeAndCompressBlob(safeBlob);
	if (compressed) {
		return compressed;
	}

	if (sniffed) {
		return {
			blob: safeBlob,
			ext: sniffed.ext,
			needsCdnTransform:
				sniffed.ext === 'heic' || sniffed.ext === 'avif' || buffer.byteLength > 1024 * 1024
		};
	}

	const typeLabel = source.type || 'unknown';
	throw new Error(
		`Unsupported or corrupted image (${typeLabel}). Please choose a JPG, PNG, or WebP photo.`
	);
}

export async function uploadPartyThumbnail(
	blob: Blob,
	ext: PartyImageExt = 'webp',
	needsCdnTransform = false
): Promise<string> {
	const currentUser = auth.currentUser;
	if (!currentUser) {
		throw new Error('Please sign in again.');
	}

	const idToken = await currentUser.getIdToken();
	const ikAuthRes = await apiFetch('/imagekit/auth?purpose=party', {
		headers: { Authorization: `Bearer ${idToken}` }
	});
	const ikAuth = await ikAuthRes.json().catch(() => ({}));
	if (!ikAuthRes.ok) {
		throw new Error(ikAuth.error || 'Unable to authorize thumbnail upload.');
	}

	const serverPubKey = typeof ikAuth.publicKey === 'string' ? ikAuth.publicKey.trim() : '';
	const keySource = serverPubKey ? 'server' : 'remote-config';
	const publicKey = (serverPubKey || (await ensureImageKitPublicKey())).trim();
	const token = typeof ikAuth.token === 'string' ? ikAuth.token.trim() : '';
	const signature = typeof ikAuth.signature === 'string' ? ikAuth.signature.trim() : '';
	const expire =
		ikAuth.expire !== undefined && ikAuth.expire !== null ? String(ikAuth.expire).trim() : '';

	if (!publicKey || !publicKey.startsWith('public_') || !token || !signature || !expire) {
		throw new Error(
			`Media upload auth incomplete (src=${keySource}, hasKey=${Boolean(publicKey)}, hasSig=${Boolean(signature)}).`
		);
	}

	const fileName = `party_${currentUser.uid}_${Date.now()}.${ext}`;
	const folder =
		typeof ikAuth.folder === 'string' && ikAuth.folder.trim() !== ''
			? ikAuth.folder.trim()
			: '/vibelive/party-rooms';

	const formData = new FormData();
	formData.append('file', blob, fileName);
	formData.append('fileName', fileName);
	formData.append('folder', folder);
	formData.append('publicKey', publicKey);
	formData.append('signature', signature);
	formData.append('expire', expire);
	formData.append('token', token);

	const uploadRes = await fetch('https://upload.imagekit.io/api/v1/files/upload', {
		method: 'POST',
		body: formData
	});
	const uploadData = await uploadRes.json().catch(() => ({}));
	if (!uploadRes.ok || !uploadData.url) {
		if (uploadRes.status === 401) {
			let apiHost = 'unknown';
			try {
				apiHost = new URL(getCurrentApiBaseUrl()).host;
			} catch {
				// Ignore
			}
			const keyTag = `${publicKey.slice(0, 12)}...${publicKey.slice(-2)}`;
			throw new Error(
				`${uploadData.message || 'ImageKit authentication failed.'} [api=${apiHost}, src=${keySource}, key=${keyTag}]`
			);
		}
		throw new Error(uploadData.message || 'Thumbnail upload failed. Please try again.');
	}

	const rawUrl = String(uploadData.url).trim();
	if (needsCdnTransform && rawUrl.startsWith('https://')) {
		const sep = rawUrl.includes('?') ? '&' : '?';
		return `${rawUrl}${sep}tr=w-${PARTY_THUMBNAIL_SIZE},h-${PARTY_THUMBNAIL_SIZE},fo-auto,f-webp`;
	}

	return rawUrl;
}
