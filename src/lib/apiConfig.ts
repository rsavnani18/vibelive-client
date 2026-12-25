import { isNativeApp } from './auth';
import { app } from './firebase';

export type AppMode = 'debug' | 'production';

export interface AppRemoteConfig {
	apiBaseUrl: string;
	fallbackApiUrls: string[];
	gamesApiBaseUrl: string;
	fallbackGamesApiUrls: string[];
	imagekitPublicKey: string;
	zegoAppId: string;
	zegoServerUrl: string;
	apiTimeoutMs: number;
	maintenanceMode: boolean;
	maintenanceMessage: string;
	minApkVersion: string;
	latestApkVersion: string;
	apkDownloadUrl: string;
	enableUpdatePopup: boolean;
	updateMessage: string;
	isCarRaceEnable: boolean;
}

export interface ApkUpdateState {
	show: boolean;
	force: boolean;
	installedVersion: string;
	targetVersion: string;
	downloadUrl: string;
	message: string;
}

export interface ApiFetchOptions extends RequestInit {
	/** Set false for non-idempotent requests if you never want automatic retry */
	retryOnFailover?: boolean;
}

const CACHE_KEY = 'vibelive_remote_config_v2';
const NORMAL_FETCH_INTERVAL_MS = 15 * 60 * 1000; // 15 min cache
const FORCE_REFRESH_COOLDOWN_MS = 60 * 1000; // Avoid Firebase throttling
const FAILOVER_STATUS_CODES = new Set([402, 429, 502, 503, 504]);

export const APP_MODE: AppMode = __APP_MODE__ === 'debug' ? 'debug' : 'production';
const IS_DEBUG_MODE = APP_MODE === 'debug';

function normalizeBaseUrl(raw: string): string {
	const cleaned = raw.trim().replace(/\/+$/, '');
	if (!cleaned) return '';
	if (
		cleaned.startsWith('https://') ||
		cleaned.startsWith('http://localhost') ||
		cleaned.startsWith('http://127.0.0.1') ||
		(IS_DEBUG_MODE && cleaned.startsWith('http://'))
	) {
		return cleaned;
	}
	return '';
}

function normalizeZegoAppId(raw: string): string {
	return raw.trim().replace(/\D+/g, '');
}

function normalizeZegoServerUrl(raw: string): string {
	const cleaned = raw.trim();
	if (cleaned.startsWith('wss://') || (IS_DEBUG_MODE && cleaned.startsWith('ws://'))) {
		return cleaned;
	}
	return '';
}

const ENV_API_BASE_URL = normalizeBaseUrl(__DEBUG_API_BASE_URL__);
const ENV_GAMES_API_BASE_URL = normalizeBaseUrl(__DEBUG_GAMES_API_BASE_URL__);
const ENV_IMAGEKIT_PUBLIC_KEY = __DEBUG_IMAGEKIT_PUBLIC_KEY__.trim();
const ENV_ZEGO_APP_ID = normalizeZegoAppId(__DEBUG_ZEGO_APP_ID__);
const ENV_ZEGO_SERVER_URL = normalizeZegoServerUrl(__DEBUG_ZEGO_SERVER_URL__);

export function isDebugMode(): boolean {
	return IS_DEBUG_MODE;
}

const DEFAULT_CONFIG: AppRemoteConfig = {
	apiBaseUrl: '',
	fallbackApiUrls: [],
	gamesApiBaseUrl: '',
	fallbackGamesApiUrls: [],
	imagekitPublicKey: '',
	zegoAppId: '',
	zegoServerUrl: '',
	apiTimeoutMs: 12000,
	maintenanceMode: false,
	maintenanceMessage: 'VibeLive is undergoing quick maintenance. Please try again shortly.',
	minApkVersion: '1.0.0',
	latestApkVersion: '1.0.0',
	apkDownloadUrl: '',
	enableUpdatePopup: false,
	updateMessage: 'A new version of VibeLive is available with improvements and fixes.',
	isCarRaceEnable: false
};

const DEBUG_CONFIG: AppRemoteConfig = {
	...DEFAULT_CONFIG,
	apiBaseUrl: ENV_API_BASE_URL,
	gamesApiBaseUrl: ENV_GAMES_API_BASE_URL,
	imagekitPublicKey: ENV_IMAGEKIT_PUBLIC_KEY,
	zegoAppId: ENV_ZEGO_APP_ID,
	zegoServerUrl: ENV_ZEGO_SERVER_URL,
	isCarRaceEnable: true
};

function readCachedConfig(): AppRemoteConfig {
	if (IS_DEBUG_MODE) return { ...DEBUG_CONFIG };
	if (typeof window === 'undefined') return { ...DEFAULT_CONFIG };
	try {
		const raw = localStorage.getItem(CACHE_KEY);
		if (!raw) return { ...DEFAULT_CONFIG };
		const parsed = JSON.parse(raw) as Partial<AppRemoteConfig>;
		const apiBaseUrl = normalizeBaseUrl(parsed.apiBaseUrl || '');
		const gamesApiBaseUrl = normalizeBaseUrl(parsed.gamesApiBaseUrl || '');
		const fallbackApiUrls = Array.isArray(parsed.fallbackApiUrls)
			? parsed.fallbackApiUrls.map((u) => normalizeBaseUrl(String(u))).filter(Boolean)
			: [];
		const fallbackGamesApiUrls = Array.isArray(parsed.fallbackGamesApiUrls)
			? parsed.fallbackGamesApiUrls.map((u) => normalizeBaseUrl(String(u))).filter(Boolean)
			: [];
		const apiTimeoutMs =
			typeof parsed.apiTimeoutMs === 'number' && parsed.apiTimeoutMs >= 3000
				? Math.min(parsed.apiTimeoutMs, 30000)
				: DEFAULT_CONFIG.apiTimeoutMs;

		return {
			apiBaseUrl,
			fallbackApiUrls,
			gamesApiBaseUrl,
			fallbackGamesApiUrls,
			imagekitPublicKey:
				typeof parsed.imagekitPublicKey === 'string' ? parsed.imagekitPublicKey.trim() : '',
			zegoAppId:
				typeof parsed.zegoAppId === 'string' || typeof parsed.zegoAppId === 'number'
					? normalizeZegoAppId(String(parsed.zegoAppId))
					: '',
			zegoServerUrl:
				typeof parsed.zegoServerUrl === 'string'
					? normalizeZegoServerUrl(parsed.zegoServerUrl)
					: '',
			apiTimeoutMs,
			maintenanceMode: Boolean(parsed.maintenanceMode),
			maintenanceMessage:
				typeof parsed.maintenanceMessage === 'string' && parsed.maintenanceMessage.trim()
					? parsed.maintenanceMessage.trim()
					: DEFAULT_CONFIG.maintenanceMessage,
			minApkVersion:
				typeof parsed.minApkVersion === 'string' && parsed.minApkVersion.trim()
					? parsed.minApkVersion.trim()
					: DEFAULT_CONFIG.minApkVersion,
			latestApkVersion:
				typeof parsed.latestApkVersion === 'string' && parsed.latestApkVersion.trim()
					? parsed.latestApkVersion.trim()
					: DEFAULT_CONFIG.latestApkVersion,
			apkDownloadUrl:
				typeof parsed.apkDownloadUrl === 'string' ? parsed.apkDownloadUrl.trim() : '',
			enableUpdatePopup: Boolean(parsed.enableUpdatePopup),
			updateMessage:
				typeof parsed.updateMessage === 'string' && parsed.updateMessage.trim()
					? parsed.updateMessage.trim()
					: DEFAULT_CONFIG.updateMessage,
			isCarRaceEnable: Boolean(parsed.isCarRaceEnable)
		};
	} catch {
		return { ...DEFAULT_CONFIG };
	}
}

function saveCachedConfig(cfg: AppRemoteConfig) {
	if (IS_DEBUG_MODE || typeof window === 'undefined') return;
	try {
		localStorage.setItem(CACHE_KEY, JSON.stringify(cfg));
	} catch {
		// Ignore storage errors
	}
}

let currentConfig: AppRemoteConfig = readCachedConfig();
let activeBaseUrl: string = IS_DEBUG_MODE ? ENV_API_BASE_URL : currentConfig.apiBaseUrl;
let activeGamesBaseUrl: string = IS_DEBUG_MODE
	? ENV_GAMES_API_BASE_URL
	: currentConfig.gamesApiBaseUrl;
let initPromise: Promise<AppRemoteConfig> | null = null;
let lastForceRefreshAt = 0;

function parseFallbackList(rawJson: string): string[] {
	try {
		const parsed = JSON.parse(rawJson);
		if (!Array.isArray(parsed)) return [];
		return parsed
			.map((item) => normalizeBaseUrl(String(item || '')))
			.filter((url): url is string => Boolean(url));
	} catch {
		return [];
	}
}

async function fetchFromRemoteConfig(force = false): Promise<AppRemoteConfig> {
	if (IS_DEBUG_MODE) return DEBUG_CONFIG;
	if (typeof window === 'undefined') return currentConfig;

	try {
		const { getRemoteConfig, fetchAndActivate, getValue, isSupported } = await import(
			'firebase/remote-config'
		);
		if (!(await isSupported())) return currentConfig;

		const rc = getRemoteConfig(app);
		rc.defaultConfig = {
			api_base_url: DEFAULT_CONFIG.apiBaseUrl,
			fallback_api_urls: JSON.stringify(DEFAULT_CONFIG.fallbackApiUrls),
			games_api_base_url: DEFAULT_CONFIG.gamesApiBaseUrl,
			fallback_games_api_urls: JSON.stringify(DEFAULT_CONFIG.fallbackGamesApiUrls),
			imagekit_public_key: DEFAULT_CONFIG.imagekitPublicKey,
			zego_app_id: DEFAULT_CONFIG.zegoAppId,
			zego_server_url: DEFAULT_CONFIG.zegoServerUrl,
			api_timeout_ms: DEFAULT_CONFIG.apiTimeoutMs,
			maintenance_mode: DEFAULT_CONFIG.maintenanceMode,
			maintenance_message: DEFAULT_CONFIG.maintenanceMessage,
			min_apk_version: DEFAULT_CONFIG.minApkVersion,
			latest_apk_version: DEFAULT_CONFIG.latestApkVersion,
			apk_download_url: DEFAULT_CONFIG.apkDownloadUrl,
			enable_update_popup: DEFAULT_CONFIG.enableUpdatePopup,
			update_message: DEFAULT_CONFIG.updateMessage,
			is_car_race_enable: DEFAULT_CONFIG.isCarRaceEnable
		};
		rc.settings.fetchTimeoutMillis = 8000;
		rc.settings.minimumFetchIntervalMillis = force ? 0 : NORMAL_FETCH_INTERVAL_MS;

		await fetchAndActivate(rc);

		const apiBaseUrl = normalizeBaseUrl(getValue(rc, 'api_base_url').asString());
		const fallbackApiUrls = parseFallbackList(getValue(rc, 'fallback_api_urls').asString());
		const gamesApiBaseUrl = normalizeBaseUrl(getValue(rc, 'games_api_base_url').asString());
		const fallbackGamesApiUrls = parseFallbackList(
			getValue(rc, 'fallback_games_api_urls').asString()
		);
		const imagekitPublicKey = getValue(rc, 'imagekit_public_key').asString().trim();
		const zegoAppId = normalizeZegoAppId(getValue(rc, 'zego_app_id').asString());
		const zegoServerUrl = normalizeZegoServerUrl(getValue(rc, 'zego_server_url').asString());
		const rawTimeout = getValue(rc, 'api_timeout_ms').asNumber();
		const apiTimeoutMs =
			Number.isFinite(rawTimeout) && rawTimeout >= 3000
				? Math.min(rawTimeout, 30000)
				: DEFAULT_CONFIG.apiTimeoutMs;

		const next: AppRemoteConfig = {
			apiBaseUrl: apiBaseUrl || currentConfig.apiBaseUrl,
			fallbackApiUrls,
			gamesApiBaseUrl: gamesApiBaseUrl || currentConfig.gamesApiBaseUrl,
			fallbackGamesApiUrls,
			imagekitPublicKey: imagekitPublicKey || currentConfig.imagekitPublicKey,
			zegoAppId: zegoAppId || currentConfig.zegoAppId,
			zegoServerUrl: zegoServerUrl || currentConfig.zegoServerUrl,
			apiTimeoutMs,
			maintenanceMode: getValue(rc, 'maintenance_mode').asBoolean(),
			maintenanceMessage:
				getValue(rc, 'maintenance_message').asString().trim() ||
				DEFAULT_CONFIG.maintenanceMessage,
			minApkVersion:
				getValue(rc, 'min_apk_version').asString().trim() || DEFAULT_CONFIG.minApkVersion,
			latestApkVersion:
				getValue(rc, 'latest_apk_version').asString().trim() || DEFAULT_CONFIG.latestApkVersion,
			apkDownloadUrl: getValue(rc, 'apk_download_url').asString().trim(),
			enableUpdatePopup: getValue(rc, 'enable_update_popup').asBoolean(),
			updateMessage:
				getValue(rc, 'update_message').asString().trim() || DEFAULT_CONFIG.updateMessage,
			isCarRaceEnable: getValue(rc, 'is_car_race_enable').asBoolean()
		};

		const primaryChanged = next.apiBaseUrl !== currentConfig.apiBaseUrl;
		const gamesPrimaryChanged = next.gamesApiBaseUrl !== currentConfig.gamesApiBaseUrl;
		currentConfig = next;

		if (primaryChanged || !activeBaseUrl) {
			activeBaseUrl = next.apiBaseUrl;
		}
		if (gamesPrimaryChanged || !activeGamesBaseUrl) {
			activeGamesBaseUrl = next.gamesApiBaseUrl;
		}
		saveCachedConfig(next);
	} catch {
		// Keep cached values if fetch fails
	}

	return currentConfig;
}

export function getAppConfig(): AppRemoteConfig {
	return IS_DEBUG_MODE ? DEBUG_CONFIG : currentConfig;
}

export function getCurrentApiBaseUrl(): string {
	if (IS_DEBUG_MODE) return ENV_API_BASE_URL;
	return activeBaseUrl || currentConfig.apiBaseUrl;
}

export function getGamesApiBaseUrl(): string {
	if (IS_DEBUG_MODE) return ENV_GAMES_API_BASE_URL;
	return activeGamesBaseUrl || currentConfig.gamesApiBaseUrl;
}

export async function ensureGamesApiBaseUrl(): Promise<string> {
	if (IS_DEBUG_MODE) return ENV_GAMES_API_BASE_URL;
	const existing = activeGamesBaseUrl || currentConfig.gamesApiBaseUrl;
	if (existing) return existing;
	await initRemoteConfig().catch(() => {});
	if (activeGamesBaseUrl || currentConfig.gamesApiBaseUrl) {
		return activeGamesBaseUrl || currentConfig.gamesApiBaseUrl;
	}
	const refreshed = await refreshRemoteConfig(true, true);
	return activeGamesBaseUrl || refreshed.gamesApiBaseUrl;
}

function getGamesOriginUrl(baseUrl: string): string {
	return baseUrl.replace(/\/api\/v1\/?$/i, '').replace(/\/+$/, '');
}

export function getImageKitPublicKey(): string {
	if (IS_DEBUG_MODE) return ENV_IMAGEKIT_PUBLIC_KEY;
	return currentConfig.imagekitPublicKey;
}

export async function ensureImageKitPublicKey(): Promise<string> {
	if (IS_DEBUG_MODE) return ENV_IMAGEKIT_PUBLIC_KEY;
	if (currentConfig.imagekitPublicKey) return currentConfig.imagekitPublicKey;
	await initRemoteConfig();
	if (currentConfig.imagekitPublicKey) return currentConfig.imagekitPublicKey;
	const refreshed = await refreshRemoteConfig(true, true);
	return refreshed.imagekitPublicKey;
}

export function getZegoConfig(): { appId: string; serverUrl: string } {
	if (IS_DEBUG_MODE) {
		return { appId: ENV_ZEGO_APP_ID, serverUrl: ENV_ZEGO_SERVER_URL };
	}
	return {
		appId: currentConfig.zegoAppId,
		serverUrl: currentConfig.zegoServerUrl
	};
}

export async function ensureZegoConfig(
	forceRefresh = false
): Promise<{ appId: string; serverUrl: string }> {
	if (IS_DEBUG_MODE) {
		return { appId: ENV_ZEGO_APP_ID, serverUrl: ENV_ZEGO_SERVER_URL };
	}
	if (forceRefresh) {
		const refreshed = await refreshRemoteConfig(true, true);
		return {
			appId: refreshed.zegoAppId,
			serverUrl: refreshed.zegoServerUrl
		};
	}
	if (currentConfig.zegoAppId) {
		return getZegoConfig();
	}
	await initRemoteConfig();
	if (currentConfig.zegoAppId) {
		return getZegoConfig();
	}
	const refreshed = await refreshRemoteConfig(true, true);
	return {
		appId: refreshed.zegoAppId,
		serverUrl: refreshed.zegoServerUrl
	};
}

export function isCarRaceEnabled(): boolean {
	return IS_DEBUG_MODE ? DEBUG_CONFIG.isCarRaceEnable : currentConfig.isCarRaceEnable;
}

export async function ensureCarRaceEnabled(forceRefresh = false): Promise<boolean> {
	if (IS_DEBUG_MODE) return DEBUG_CONFIG.isCarRaceEnable;
	if (forceRefresh) {
		const refreshed = await refreshRemoteConfig(true);
		return refreshed.isCarRaceEnable;
	}
	await initRemoteConfig();
	return currentConfig.isCarRaceEnable;
}

export function initRemoteConfig(): Promise<AppRemoteConfig> {
	if (IS_DEBUG_MODE) return Promise.resolve(DEBUG_CONFIG);
	if (!initPromise) {
		initPromise = fetchFromRemoteConfig(false);
	}
	return initPromise;
}

export async function refreshRemoteConfig(
	force = false,
	bypassCooldown = false
): Promise<AppRemoteConfig> {
	if (IS_DEBUG_MODE) return DEBUG_CONFIG;
	if (force && !bypassCooldown) {
		const now = Date.now();
		if (now - lastForceRefreshAt < FORCE_REFRESH_COOLDOWN_MS) {
			return currentConfig;
		}
		lastForceRefreshAt = now;
	}
	return await fetchFromRemoteConfig(force);
}

function dedupeBaseUrls(rawList: string[]): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	for (const url of rawList) {
		const normalized = normalizeBaseUrl(url);
		if (normalized && !seen.has(normalized)) {
			seen.add(normalized);
			result.push(normalized);
		}
	}
	return result;
}

function getCandidateBaseUrls(cfg: AppRemoteConfig): string[] {
	if (IS_DEBUG_MODE) {
		return ENV_API_BASE_URL ? [ENV_API_BASE_URL] : [];
	}
	return dedupeBaseUrls([activeBaseUrl, cfg.apiBaseUrl, ...cfg.fallbackApiUrls]);
}

function getCandidateGamesBaseUrls(cfg: AppRemoteConfig): string[] {
	if (IS_DEBUG_MODE) {
		return ENV_GAMES_API_BASE_URL ? [ENV_GAMES_API_BASE_URL] : [];
	}
	return dedupeBaseUrls([activeGamesBaseUrl, cfg.gamesApiBaseUrl, ...cfg.fallbackGamesApiUrls]);
}

function buildTargetUrl(baseUrl: string, path: string): string {
	if (path.startsWith('https://') || path.startsWith('http://')) {
		return path;
	}
	const cleanPath = path.startsWith('/') ? path : `/${path}`;
	return `${baseUrl}${cleanPath}`;
}

async function fetchWithTimeout(
	url: string,
	init: RequestInit,
	timeoutMs: number
): Promise<Response> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);

	const callerSignal = init.signal;
	const onCallerAbort = () => controller.abort();
	if (callerSignal) {
		if (callerSignal.aborted) {
			clearTimeout(timer);
			controller.abort();
		} else {
			callerSignal.addEventListener('abort', onCallerAbort, { once: true });
		}
	}

	try {
		return await fetch(url, { ...init, signal: controller.signal });
	} finally {
		clearTimeout(timer);
		callerSignal?.removeEventListener('abort', onCallerAbort);
	}
}

export async function apiFetch(path: string, options: ApiFetchOptions = {}): Promise<Response> {
	const { retryOnFailover = true, ...init } = options;

	// DEBUG MODE: strictly use .env API URL (no Remote Config, no fallback URLs)
	if (IS_DEBUG_MODE) {
		if (!ENV_API_BASE_URL) {
			throw new Error('PUBLIC_API_BASE_URL is missing in .env for debug mode.');
		}
		return await fetchWithTimeout(
			buildTargetUrl(ENV_API_BASE_URL, path),
			init,
			DEBUG_CONFIG.apiTimeoutMs
		);
	}

	// PRODUCTION MODE: strictly use Remote Config api_base_url + fallback_api_urls
	await initRemoteConfig().catch(() => {});
	if (getCandidateBaseUrls(currentConfig).length === 0) {
		await refreshRemoteConfig(true, true);
	}

	const method = (init.method || 'GET').toUpperCase();
	const isReadOnly = method === 'GET' || method === 'HEAD';

	const candidates = getCandidateBaseUrls(currentConfig);
	if (candidates.length === 0) {
		throw new Error('Unable to load server configuration. Please check your internet connection.');
	}

	const attempted = new Set<string>();
	let lastError: unknown;
	let lastResponse: Response | null = null;

	const tryCandidates = async (urls: string[]): Promise<Response | null> => {
		for (const baseUrl of urls) {
			if (attempted.has(baseUrl)) continue;
			attempted.add(baseUrl);

			try {
				const resp = await fetchWithTimeout(
					buildTargetUrl(baseUrl, path),
					init,
					currentConfig.apiTimeoutMs
				);

				if (FAILOVER_STATUS_CODES.has(resp.status) && retryOnFailover) {
					lastResponse = resp;
					continue;
				}

				activeBaseUrl = baseUrl;
				return resp;
			} catch (err) {
				lastError = err;
				const isTimeoutAbort = err instanceof DOMException && err.name === 'AbortError';
				if (!retryOnFailover || (isTimeoutAbort && !isReadOnly)) {
					throw err;
				}
			}
		}
		return null;
	};

	const firstHit = await tryCandidates(candidates);
	if (firstHit) return firstHit;

	if (retryOnFailover) {
		const refreshed = await refreshRemoteConfig(true);
		const freshCandidates = getCandidateBaseUrls(refreshed);
		const secondHit = await tryCandidates(freshCandidates);
		if (secondHit) return secondHit;
	}

	if (lastResponse) return lastResponse;
	throw lastError ?? new Error('Unable to reach VibeLive server');
}

export async function gamesApiFetch(
	path: string,
	options: ApiFetchOptions = {}
): Promise<Response> {
	const { retryOnFailover = true, ...init } = options;
	const timeoutMs = Math.max(
		IS_DEBUG_MODE ? DEBUG_CONFIG.apiTimeoutMs : currentConfig.apiTimeoutMs,
		45000
	);

	// DEBUG MODE: strictly use .env games URL
	if (IS_DEBUG_MODE) {
		if (!ENV_GAMES_API_BASE_URL) {
			throw new Error('PUBLIC_GAMES_API_BASE_URL is missing in .env for debug mode.');
		}
		return await fetchWithTimeout(buildTargetUrl(ENV_GAMES_API_BASE_URL, path), init, timeoutMs);
	}

	// PRODUCTION MODE: use games_api_base_url + optional fallback_games_api_urls
	await initRemoteConfig().catch(() => {});
	if (getCandidateGamesBaseUrls(currentConfig).length === 0) {
		await refreshRemoteConfig(true, true);
	}

	const method = (init.method || 'GET').toUpperCase();
	const isReadOnly = method === 'GET' || method === 'HEAD';

	const candidates = getCandidateGamesBaseUrls(currentConfig);
	if (candidates.length === 0) {
		throw new Error('Games server is currently unavailable.');
	}

	const attempted = new Set<string>();
	let lastError: unknown;
	let lastResponse: Response | null = null;

	const tryCandidates = async (urls: string[]): Promise<Response | null> => {
		for (const baseUrl of urls) {
			if (attempted.has(baseUrl)) continue;
			attempted.add(baseUrl);

			try {
				const resp = await fetchWithTimeout(buildTargetUrl(baseUrl, path), init, timeoutMs);

				if (FAILOVER_STATUS_CODES.has(resp.status) && retryOnFailover) {
					lastResponse = resp;
					continue;
				}

				activeGamesBaseUrl = baseUrl;
				return resp;
			} catch (err) {
				lastError = err;
				const isTimeoutAbort = err instanceof DOMException && err.name === 'AbortError';
				if (!retryOnFailover || (isTimeoutAbort && !isReadOnly)) {
					throw err;
				}
			}
		}
		return null;
	};

	const firstHit = await tryCandidates(candidates);
	if (firstHit) return firstHit;

	if (retryOnFailover) {
		const refreshed = await refreshRemoteConfig(true);
		const freshCandidates = getCandidateGamesBaseUrls(refreshed);
		const secondHit = await tryCandidates(freshCandidates);
		if (secondHit) return secondHit;
	}

	if (lastResponse) return lastResponse;
	throw lastError ?? new Error('Unable to reach VibeLive games server');
}

export async function buildGamesWsUrl(gameId: string, idToken: string): Promise<string> {
	const baseUrl = await ensureGamesApiBaseUrl();
	if (!baseUrl) {
		throw new Error(
			IS_DEBUG_MODE
				? 'PUBLIC_GAMES_API_BASE_URL is missing in .env for debug mode.'
				: 'Games server is currently unavailable.'
		);
	}

	const origin = getGamesOriginUrl(baseUrl);
	const wsOrigin = origin.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
	return `${wsOrigin}/ws/games/${encodeURIComponent(gameId)}?token=${encodeURIComponent(idToken)}`;
}

export async function wakeGamesEngine(): Promise<void> {
	try {
		const baseUrl = await ensureGamesApiBaseUrl();
		if (!baseUrl) return;
		const origin = getGamesOriginUrl(baseUrl);
		await fetchWithTimeout(`${origin}/health`, { method: 'GET' }, 8000);
	} catch {
		// Silent wake-up ping
	}
}

function compareSemver(a: string, b: string): number {
	const parse = (v: string) =>
		v
			.trim()
			.replace(/^v/i, '')
			.split('.')
			.map((n) => parseInt(n, 10) || 0);

	const pa = parse(a);
	const pb = parse(b);
	const len = Math.max(pa.length, pb.length, 3);
	for (let i = 0; i < len; i++) {
		const diff = (pa[i] || 0) - (pb[i] || 0);
		if (diff !== 0) return diff;
	}
	return 0;
}

export async function getApkUpdateState(cfg: AppRemoteConfig = currentConfig): Promise<ApkUpdateState> {
	const hidden: ApkUpdateState = {
		show: false,
		force: false,
		installedVersion: '',
		targetVersion: cfg.latestApkVersion,
		downloadUrl: '',
		message: cfg.updateMessage
	};

	if (IS_DEBUG_MODE) return hidden;
	if (typeof window === 'undefined' || !isNativeApp()) return hidden;
	if (!cfg.enableUpdatePopup || !cfg.apkDownloadUrl.startsWith('https://')) return hidden;

	try {
		const { App } = await import('@capacitor/app');
		const info = await App.getInfo();
		const installed = (info.version || '').trim();
		if (!installed) return hidden;

		if (compareSemver(installed, cfg.minApkVersion) < 0) {
			return {
				show: true,
				force: true,
				installedVersion: installed,
				targetVersion: cfg.minApkVersion,
				downloadUrl: cfg.apkDownloadUrl,
				message: cfg.updateMessage
			};
		}

		if (compareSemver(installed, cfg.latestApkVersion) < 0) {
			return {
				show: true,
				force: false,
				installedVersion: installed,
				targetVersion: cfg.latestApkVersion,
				downloadUrl: cfg.apkDownloadUrl,
				message: cfg.updateMessage
			};
		}

		return hidden;
	} catch {
		return hidden;
	}
}
