export type PartyYouTubeStatus = 'playing' | 'paused';

export interface PartyYouTubeState {
	videoId: string;
	status: PartyYouTubeStatus;
	positionSec: number;
	updatedAt: number;
	sessionId: string;
	updatedBy: string;
}

export interface YTPlayerInstance {
	loadVideoById: (opts: { videoId: string; startSeconds?: number } | string, startSeconds?: number) => void;
	cueVideoById: (opts: { videoId: string; startSeconds?: number } | string, startSeconds?: number) => void;
	playVideo: () => void;
	pauseVideo: () => void;
	seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
	mute: () => void;
	unMute: () => void;
	isMuted: () => boolean;
	setVolume: (volume: number) => void;
	getCurrentTime: () => number;
	getDuration: () => number;
	getPlayerState: () => number;
	getIframe: () => HTMLIFrameElement;
	destroy: () => void;
}

export interface YTNamespace {
	Player: new (
		element: HTMLElement | string,
		options: {
			videoId?: string;
			width?: string | number;
			height?: string | number;
			playerVars?: Record<string, string | number>;
			events?: {
				onReady?: (event: { target: YTPlayerInstance }) => void;
				onStateChange?: (event: { target: YTPlayerInstance; data: number }) => void;
				onError?: (event: { target: YTPlayerInstance; data: number }) => void;
			};
		}
	) => YTPlayerInstance;
	PlayerState: {
		UNSTARTED: -1;
		ENDED: 0;
		PLAYING: 1;
		PAUSED: 2;
		BUFFERING: 3;
		CUED: 5;
	};
}

const YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

export function extractYouTubeVideoId(rawInput: string): string | null {
	const trimmed = rawInput.trim();
	if (!trimmed) return null;

	// Direct 11-char video ID
	if (YT_ID_REGEX.test(trimmed)) {
		return trimmed;
	}

	const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
	try {
		const url = new URL(candidate);
		const host = url.hostname.toLowerCase().replace(/^www\./, '');

		// youtu.be/<id>
		if (host === 'youtu.be') {
			const seg = url.pathname.split('/').filter(Boolean)[0] ?? '';
			return YT_ID_REGEX.test(seg) ? seg : null;
		}

		// youtube.com, m.youtube.com, music.youtube.com, youtube-nocookie.com
		const isYouTubeHost =
			host === 'youtube.com' ||
			host.endsWith('.youtube.com') ||
			host === 'youtube-nocookie.com';

		if (!isYouTubeHost) return null;

		const vParam = url.searchParams.get('v')?.trim() ?? '';
		if (YT_ID_REGEX.test(vParam)) return vParam;

		const parts = url.pathname.split('/').filter(Boolean);
		if (
			parts.length >= 2 &&
			['embed', 'shorts', 'live', 'v', 'e'].includes(parts[0].toLowerCase())
		) {
			const id = parts[1].trim();
			return YT_ID_REGEX.test(id) ? id : null;
		}
	} catch {
		// Fallback regex scan for messy shared text ("Watch this https://youtu.be/...")
		const match = trimmed.match(
			/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/i
		);
		if (match?.[1] && YT_ID_REGEX.test(match[1])) {
			return match[1];
		}
	}

	return null;
}

export function parsePartyYouTubeState(
	raw: unknown,
	expectedSessionId: string
): PartyYouTubeState | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;

	const videoId = typeof r.videoId === 'string' ? r.videoId.trim() : '';
	const status = r.status === 'playing' || r.status === 'paused' ? r.status : null;
	const sessionId = typeof r.sessionId === 'string' ? r.sessionId.trim() : '';
	const updatedBy = typeof r.updatedBy === 'string' ? r.updatedBy.trim() : '';
	const positionSec = Number(r.positionSec ?? 0);
	const updatedAt = Number(r.updatedAt ?? 0);

	if (
		!YT_ID_REGEX.test(videoId) ||
		!status ||
		!Number.isFinite(positionSec) ||
		positionSec < 0 ||
		!Number.isFinite(updatedAt) ||
		updatedAt <= 0
	) {
		return null;
	}

	if (expectedSessionId && sessionId && sessionId !== expectedSessionId) {
		return null;
	}

	return {
		videoId,
		status,
		positionSec,
		updatedAt,
		sessionId,
		updatedBy
	};
}

export function computeLiveYouTubePosition(
	state: PartyYouTubeState,
	serverNowMs: number,
	maxDurationSec = 0
): number {
	let pos = Math.max(0, state.positionSec);
	if (state.status === 'playing') {
		const elapsedSec = Math.max(0, (serverNowMs - state.updatedAt) / 1000);
		pos += elapsedSec;
	}
	if (maxDurationSec > 0) {
		pos = Math.min(pos, maxDurationSec);
	}
	return pos;
}

export function formatVideoTime(totalSec: number): string {
	const safe = Math.max(0, Math.floor(Number(totalSec) || 0));
	const hrs = Math.floor(safe / 3600);
	const mins = Math.floor((safe % 3600) / 60);
	const secs = safe % 60;
	const pad2 = (n: number) => String(n).padStart(2, '0');
	if (hrs > 0) {
		return `${hrs}:${pad2(mins)}:${pad2(secs)}`;
	}
	return `${mins}:${pad2(secs)}`;
}

let ytApiPromise: Promise<YTNamespace> | null = null;

export function loadYouTubeIframeAPI(): Promise<YTNamespace> {
	if (typeof window === 'undefined') {
		return Promise.reject(new Error('YouTube player requires browser environment'));
	}

	const win = window as Window & {
		YT?: YTNamespace;
		onYouTubeIframeAPIReady?: () => void;
	};

	if (win.YT?.Player) {
		return Promise.resolve(win.YT);
	}

	if (ytApiPromise) return ytApiPromise;

	ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
		const timeout = setTimeout(() => {
			ytApiPromise = null;
			reject(new Error('YouTube player script timed out'));
		}, 12_000);

		const prevCallback = win.onYouTubeIframeAPIReady;
		win.onYouTubeIframeAPIReady = () => {
			clearTimeout(timeout);
			if (typeof prevCallback === 'function') {
				try {
					prevCallback();
				} catch {
					// Ignore previous callback error
				}
			}
			if (win.YT?.Player) {
				resolve(win.YT);
			} else {
				ytApiPromise = null;
				reject(new Error('YouTube IFrame API unavailable'));
			}
		};

		if (!document.querySelector('script[data-vibelive-yt-api="true"]')) {
			const script = document.createElement('script');
			script.src = 'https://www.youtube.com/iframe_api';
			script.async = true;
			script.dataset.vibeliveYtApi = 'true';
			script.onerror = () => {
				clearTimeout(timeout);
				ytApiPromise = null;
				reject(new Error('Failed to load YouTube IFrame API'));
			};
			document.head.appendChild(script);
		}
	});

	return ytApiPromise;
}
