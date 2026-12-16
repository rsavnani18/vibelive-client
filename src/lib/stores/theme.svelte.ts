import { isNativeApp } from '#lib/auth';
import { StatusBar, Style } from '@capacitor/status-bar';

const isBrowser = typeof window !== 'undefined';

let darkMode = $state(false);

async function syncNativeStatusBar(isDark: boolean) {
	if (!isBrowser || !isNativeApp()) return;
	try {
		await StatusBar.setOverlaysWebView({ overlay: true });
		await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
	} catch {
		// Ignore on unsupported devices
	}
}

export function applyThemeToDocument(isDark: boolean) {
	if (!isBrowser) return;
	const root = document.documentElement;
	if (isDark) {
		root.classList.add('dark');
	} else {
		root.classList.remove('dark');
	}

	const themeMeta = document.querySelector('meta[name="theme-color"]');
	if (themeMeta) {
		themeMeta.setAttribute('content', isDark ? '#220512' : '#f8f5fb');
	}

	void syncNativeStatusBar(isDark);
}

export function isDarkMode(): boolean {
	return darkMode;
}

export function setDarkMode(enabled: boolean) {
	darkMode = enabled;
	applyThemeToDocument(enabled);
}

export function initSessionTheme() {
	darkMode = false;
	applyThemeToDocument(false);
}
