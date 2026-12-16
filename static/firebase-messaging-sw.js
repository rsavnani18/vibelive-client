/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/11.0.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.0.0/firebase-messaging-compat.js');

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
	const messaging = firebase.messaging();

	messaging.onBackgroundMessage((payload) => {
		const data = payload.data || {};
		const title = payload.notification?.title || data.title || 'VibeLive';
		const body = payload.notification?.body || data.body || 'You have a new update';
		const icon = payload.notification?.image || '/vibe-live.webp';

		self.registration.showNotification(title, {
			body,
			icon,
			badge: '/vibe-live.webp',
			tag: data.type || 'vibelive_push',
			data: {
				route: data.route || '/home'
			}
		});
	});
}

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const targetRoute = event.notification?.data?.route || '/home';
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
