import { isNativeApp } from '#lib/auth';

interface VibeLivePartyNativeBridge {
	setKeepScreenOn?: (enable: boolean) => void;
	startPartyRoomService?: (roomId: string, roomTitle: string, micActive: boolean) => void;
	stopPartyRoomService?: () => void;
	isIgnoringBatteryOptimizations?: () => boolean;
	openBatteryOptimizationSettings?: () => void;
}

export interface NativePartyRoomSyncState {
	active: boolean;
	roomId?: string;
	roomTitle?: string;
	micActive?: boolean;
}

let lastState: NativePartyRoomSyncState = { active: false };
let lastSignature = 'inactive';
let webWakeLock: WakeLockSentinel | null = null;
let wakeLockReqInFlight = false;

function getNativeBridge(): VibeLivePartyNativeBridge | null {
	if (typeof window === 'undefined' || !isNativeApp()) return null;
	return (
		(window as Window & { VibeLiveNative?: VibeLivePartyNativeBridge }).VibeLiveNative ?? null
	);
}

async function acquireWebWakeLock() {
	if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
	if (wakeLockReqInFlight || (webWakeLock && !webWakeLock.released)) return;

	const wakeLockApi = typeof navigator !== 'undefined' ? navigator.wakeLock : undefined;
	if (!wakeLockApi?.request) return;

	wakeLockReqInFlight = true;
	try {
		webWakeLock = await wakeLockApi.request('screen');
	} catch {
		// Ignore unsupported or battery-saver browser rejection
	} finally {
		wakeLockReqInFlight = false;
	}
}

function releaseWebWakeLock() {
	const sentinel = webWakeLock;
	webWakeLock = null;
	if (sentinel && !sentinel.released) {
		void sentinel.release().catch(() => {});
	}
}

export function syncNativePartyRoom(state: NativePartyRoomSyncState, force = false) {
	lastState = state;
	const bridge = getNativeBridge();

	if (!state.active) {
		if (!force && lastSignature === 'inactive') return;
		lastSignature = 'inactive';

		if (bridge) {
			try {
				bridge.stopPartyRoomService?.();
				bridge.setKeepScreenOn?.(false);
			} catch {
				// Ignore native bridge error
			}
		} else {
			releaseWebWakeLock();
		}
		return;
	}

	const roomId = (state.roomId ?? '').trim();
	const roomTitle = (state.roomTitle ?? 'VibeLive Party Room').trim() || 'VibeLive Party Room';
	const micActive = Boolean(state.micActive);
	const sig = `active|${roomId}|${roomTitle}|${micActive ? '1' : '0'}`;

	if (!force && sig === lastSignature) return;
	lastSignature = sig;

	if (bridge) {
		try {
			bridge.setKeepScreenOn?.(true);
			bridge.startPartyRoomService?.(roomId, roomTitle, micActive);
		} catch {
			// Ignore native bridge error
		}
	} else {
		void acquireWebWakeLock();
	}
}

/**
 * Call when app returns to foreground (e.g. after mic permission dialog or switching apps)
 * so Android upgrades the Foreground Service to mediaPlayback|microphone if mic is now granted.
 */
export function resyncNativePartyRoomOnForeground() {
	if (!lastState.active) return;
	syncNativePartyRoom(lastState, true);
}

export function isIgnoringBatteryOptimizations(): boolean {
	const bridge = getNativeBridge();
	if (!bridge?.isIgnoringBatteryOptimizations) return true;
	try {
		return Boolean(bridge.isIgnoringBatteryOptimizations());
	} catch {
		return true;
	}
}

export function openBatteryOptimizationSettings() {
	const bridge = getNativeBridge();
	if (!bridge?.openBatteryOptimizationSettings) return;
	try {
		bridge.openBatteryOptimizationSettings();
	} catch {
		// Ignore native bridge error
	}
}
