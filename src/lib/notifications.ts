import { goto } from '$app/navigation';
import {
	PUBLIC_API_BASE_URL,
	PUBLIC_FIREBASE_API_KEY,
	PUBLIC_FIREBASE_APP_ID,
	PUBLIC_FIREBASE_AUTH_DOMAIN,
	PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
	PUBLIC_FIREBASE_PROJECT_ID,
	PUBLIC_FIREBASE_STORAGE_BUCKET,
	PUBLIC_FIREBASE_VAPID_KEY
} from '$app/env/public';
import { isNativeApp } from './auth';
import { app, auth } from './firebase';

export type PushPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

let activeFcmToken: string | null = null;
let listenersBound = false;

async function syncTokenWithBackend(token: string, platform: 'android' | 'web') {
	const user = auth.currentUser;
	if (!user || !token) return;

	activeFcmToken = token;
	try {
		const idToken = await user.getIdToken();
		await fetch(`${PUBLIC_API_BASE_URL}/notifications/token`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${idToken}`
			},
			body: JSON.stringify({ token, platform })
		});
	} catch {
		// Silent retry on next app open
	}
}

export async function unregisterPushToken() {
	const user = auth.currentUser;
	const token = activeFcmToken;
	activeFcmToken = null;

	if (!user || !token) return;
	try {
		const idToken = await user.getIdToken();
		await fetch(`${PUBLIC_API_BASE_URL}/notifications/token`, {
			method: 'DELETE',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${idToken}`
			},
			body: JSON.stringify({ token })
		});
	} catch {
		// Ignore cleanup errors during logout
	}
}

// Check current permission without triggering OS popup
export async function getNotificationPromptStatus(): Promise<PushPermissionState> {
	if (typeof window === 'undefined') return 'unsupported';

	if (isNativeApp()) {
		try {
			const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
			const perm = await FirebaseMessaging.checkPermissions();
			if (perm.receive === 'granted') return 'granted';
			if (perm.receive === 'denied') return 'denied';
			return 'prompt';
		} catch {
			return 'unsupported';
		}
	}

	if (!('Notification' in window) || !('serviceWorker' in navigator) || !PUBLIC_FIREBASE_VAPID_KEY) {
		return 'unsupported';
	}

	const { isSupported } = await import('firebase/messaging');
	if (!(await isSupported())) return 'unsupported';

	if (Notification.permission === 'granted') return 'granted';
	if (Notification.permission === 'denied') return 'denied';
	return 'prompt';
}

// Silently register token if permission is already granted
export async function initPushNotificationsIfGranted() {
	if (typeof window === 'undefined' || !auth.currentUser) return;
	const status = await getNotificationPromptStatus();
	if (status === 'granted') {
		await requestAndInitPushNotifications();
	}
}

// Ask user permission (on button tap) and register token on Web or Android APK
export async function requestAndInitPushNotifications(): Promise<PushPermissionState> {
	if (typeof window === 'undefined' || !auth.currentUser) return 'unsupported';

	if (isNativeApp()) {
		return await initAndroidNativePush();
	}
	return await initWebPush();
}

async function initAndroidNativePush(): Promise<PushPermissionState> {
	try {
		const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');

		if (!listenersBound) {
			listenersBound = true;

			await Promise.allSettled([
				FirebaseMessaging.createChannel({
					id: 'messages',
					name: 'Direct Messages',
					description: 'New private messages from VibeLive users',
					importance: 4,
					visibility: 1,
					vibration: true
				}),
				FirebaseMessaging.createChannel({
					id: 'live_activity',
					name: 'Live Rooms & Friends',
					description: 'Party room invites and friend online alerts',
					importance: 4,
					visibility: 1,
					vibration: true
				}),
				FirebaseMessaging.createChannel({
					id: 'rewards',
					name: 'Rewards & Games',
					description: 'Daily check-in reminders and game win rewards',
					importance: 4,
					visibility: 1,
					vibration: true
				})
			]);

			await FirebaseMessaging.addListener('tokenReceived', (event) => {
				if (event.token) {
					void syncTokenWithBackend(event.token, 'android');
				}
			});

			await FirebaseMessaging.addListener('notificationActionPerformed', (event) => {
				const data = (event.notification?.data ?? {}) as Record<string, string>;
				if (data.route) {
					void goto(data.route);
				}
			});
		}

		let perm = await FirebaseMessaging.checkPermissions();
		if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
			perm = await FirebaseMessaging.requestPermissions();
		}
		if (perm.receive !== 'granted') {
			return perm.receive === 'denied' ? 'denied' : 'prompt';
		}

		const { token } = await FirebaseMessaging.getToken();
		if (token) {
			await syncTokenWithBackend(token, 'android');
		}
		return 'granted';
	} catch {
		return 'unsupported';
	}
}

async function initWebPush(): Promise<PushPermissionState> {
	try {
		if (!('Notification' in window) || !('serviceWorker' in navigator) || !PUBLIC_FIREBASE_VAPID_KEY) {
			return 'unsupported';
		}

		const { getMessaging, getToken, onMessage, isSupported } = await import('firebase/messaging');
		if (!(await isSupported())) return 'unsupported';

		if (!listenersBound) {
			listenersBound = true;
			navigator.serviceWorker.addEventListener('message', (event) => {
				if (event.data?.type === 'VIBELIVE_NAVIGATE' && typeof event.data.route === 'string') {
					void goto(event.data.route);
				}
			});
		}

		let permission = Notification.permission;
		if (permission === 'default') {
			permission = await Notification.requestPermission();
		}
		if (permission !== 'granted') {
			return permission === 'denied' ? 'denied' : 'prompt';
		}

		const swUrl = new URL('/firebase-messaging-sw.js', window.location.origin);
		swUrl.searchParams.set('apiKey', PUBLIC_FIREBASE_API_KEY);
		swUrl.searchParams.set('authDomain', PUBLIC_FIREBASE_AUTH_DOMAIN);
		swUrl.searchParams.set('projectId', PUBLIC_FIREBASE_PROJECT_ID);
		swUrl.searchParams.set('storageBucket', PUBLIC_FIREBASE_STORAGE_BUCKET);
		swUrl.searchParams.set('messagingSenderId', PUBLIC_FIREBASE_MESSAGING_SENDER_ID);
		swUrl.searchParams.set('appId', PUBLIC_FIREBASE_APP_ID);

		const registration = await navigator.serviceWorker.register(swUrl.toString());
		const messaging = getMessaging(app);

		const token = await getToken(messaging, {
			vapidKey: PUBLIC_FIREBASE_VAPID_KEY,
			serviceWorkerRegistration: registration
		});

		if (token) {
			await syncTokenWithBackend(token, 'web');
		}

		// Show foreground browser notification with app icon when tab is open
		onMessage(messaging, (payload) => {
			const data = payload.data ?? {};
			const targetRoute = data.route || '/home';
			const currentFull = `${window.location.pathname}${window.location.search}`;
			if (currentFull === targetRoute) return;

			if (Notification.permission === 'granted') {
				const n = new Notification(payload.notification?.title || data.title || 'VibeLive', {
					body: payload.notification?.body || data.body || '',
					icon: payload.notification?.image || '/vibe-live.webp',
					tag: data.type || 'vibelive_fg'
				});
				n.onclick = () => {
					window.focus();
					n.close();
					void goto(targetRoute);
				};
			}
		});

		return 'granted';
	} catch {
		return 'unsupported';
	}
}
