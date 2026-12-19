/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/11.0.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.0.0/firebase-messaging-compat.js');

const ALLOWED_ROUTE_PREFIXES = ['/home', '/messages', '/profile', '/party/', '/u/', '/create-party'];

function sanitizeInternalRoute(raw) {
	if (typeof raw !== 'string') return '/home';
	const cleaned = raw.trim();
	if (
		!cleaned ||
		cleaned.length > 256 ||
		!cleaned.startsWith('/') ||
		cleaned.startsWith('//') ||
		cleaned.includes('\\') ||
		cleaned.includes('..') ||
		/[\r\n\0]/.test(cleaned)
	) {
		return '/home';
	}
	try {
		const parsed = new URL(cleaned, self.location.origin);
		if (parsed.origin !== self.location.origin) return '/home';
		const pathAllowed = ALLOWED_ROUTE_PREFIXES.some(
			(prefix) =>
				parsed.pathname === prefix ||
				parsed.pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)
		);
		if (!pathAllowed) return '/home';
		return `${parsed.pathname}${parsed.search}${parsed.hash}`;
	} catch {
		return '/home';
	}
}

const params = new URL(self.location.href).searchParams;

const firebaseConfig = {
	apiKey: params.get('apiKey') || '',
	authDomain: params.get('authDomain') || '',
	projectId: params.get('projectId') || '',
	storageBucket: params.get('storageBucket') || '',
	messagingSenderId: params.get('messagingSenderId') || '',
	appId: params.get('appId') || ''
};

if (firebaseConfig.apiKey && firebaseConfig.projectId) {
	firebase.initializeApp(firebaseConfig);
	firebase.messaging();
}

self.addEventListener('notificationclick', (event) => {
	event.notification.close();

	const rawData = event.notification?.data || {};
	const fcmData = rawData.FCM_MSG?.data || rawData;
	const targetRoute = sanitizeInternalRoute(fcmData.route);
	const targetUrl = new URL(targetRoute, self.location.origin).href;

	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
			for (const client of windowClients) {
				if ('focus' in client) {
					client.focus();
					client.postMessage({ type: 'VIBELIVE_NAVIGATE', route: targetRoute });
					return;
				}
			}
			if (self.clients.openWindow) {
				return self.clients.openWindow(targetUrl);
			}
		})
	);
});
