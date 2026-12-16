const isBrowser = typeof window !== 'undefined';

export function formatCacheSize(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
	const units = ['B', 'KB', 'MB', 'GB'];
	let value = bytes;
	let unitIdx = 0;

	while (value >= 1024 && unitIdx < units.length - 1) {
		value /= 1024;
		unitIdx += 1;
	}

	return unitIdx === 0 ? `${Math.round(value)} B` : `${value.toFixed(1)} ${units[unitIdx]}`;
}

export async function calculateAppCacheBytes(): Promise<number> {
	if (!isBrowser) return 0;

	let totalBytes = 0;

	// 1. Measure CacheStorage (Browser & Android Capacitor WebView HTTP/Asset caches)
	try {
		if ('caches' in window) {
			const keys = await caches.keys();
			for (const key of keys) {
				const cache = await caches.open(key);
				const requests = await cache.keys();
				for (const req of requests) {
					const res = await cache.match(req);
					if (!res) continue;
					const contentLen = res.headers.get('content-length');
					if (contentLen) {
						totalBytes += Number(contentLen) || 0;
					} else {
						const buf = await res.clone().arrayBuffer();
						totalBytes += buf.byteLength;
					}
				}
			}
		}
	} catch {
		// Ignore restricted cache entries
	}

	// 2. Measure sessionStorage
	try {
		for (let i = 0; i < sessionStorage.length; i++) {
			const k = sessionStorage.key(i);
			if (!k) continue;
			const v = sessionStorage.getItem(k) ?? '';
			totalBytes += (k.length + v.length) * 2;
		}
	} catch {
		// Ignore storage errors
	}

	// 3. Measure non-Firebase localStorage keys (e.g., search history, UI caches)
	try {
		for (let i = 0; i < localStorage.length; i++) {
			const k = localStorage.key(i);
			if (!k || k.startsWith('firebase:')) continue;
			const v = localStorage.getItem(k) ?? '';
			totalBytes += (k.length + v.length) * 2;
		}
	} catch {
		// Ignore storage errors
	}

	return totalBytes;
}

export async function clearAppCache(): Promise<number> {
	if (!isBrowser) return 0;

	// 1. Delete all CacheStorage buckets
	try {
		if ('caches' in window) {
			const keys = await caches.keys();
			await Promise.all(keys.map((key) => caches.delete(key)));
		}
	} catch {
		// Ignore cache deletion errors
	}

	// 2. Clear sessionStorage
	try {
		sessionStorage.clear();
	} catch {
		// Ignore storage errors
	}

	// 3. Remove non-Firebase localStorage keys while preserving active Firebase Auth session
	try {
		const removableKeys: string[] = [];
		for (let i = 0; i < localStorage.length; i++) {
			const k = localStorage.key(i);
			if (k && !k.startsWith('firebase:')) {
				removableKeys.push(k);
			}
		}
		for (const k of removableKeys) {
			localStorage.removeItem(k);
		}
	} catch {
		// Ignore storage errors
	}

	return await calculateAppCacheBytes();
}
