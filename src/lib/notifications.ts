import { goto } from '$app/navigation';
import {
	PUBLIC_FIREBASE_API_KEY,
	PUBLIC_FIREBASE_APP_ID,
	PUBLIC_FIREBASE_AUTH_DOMAIN,
	PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
	PUBLIC_FIREBASE_PROJECT_ID,
	PUBLIC_FIREBASE_STORAGE_BUCKET,
	PUBLIC_FIREBASE_VAPID_KEY
} from '$app/env/public';
import { apiFetch } from './apiConfig';
import { isNativeApp } from './auth';
import { app, auth } from './firebase';

export type PushPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface ForegroundPushBanner {
	title: string;
	body: string;
	route: string;
	imageUrl?: string;
	type?: string;
}

type ForegroundListener = (banner: ForegroundPushBanner) => void;

interface VibeLiveNativeBridge {
	consumePendingRoute?: () => string;
}

const ALLOWED_ROUTE_PREFIXES = ['/home', '/messages', '/profile', '/party/', '/u/', '/create-party'];

let activeFcmToken: string | null = null;
let listenersBound = false;
let nativeWindowBridgesBound = false;
let foregroundHandler: ForegroundListener | null = null;

function sanitizeInternalRoute(raw: unknown): string {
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
		const baseOrigin =
			typeof window !== 'undefined' ? window.location.origin : 'https://vibelive.local';
		const parsed = new URL(cleaned, baseOrigin);
		if (parsed.origin !== baseOrigin) return '/home';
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

function sanitizeNotificationImageUrl(raw: unknown): string | undefined {
	if (typeof raw !== 'string') return undefined;
	const cleaned = raw.trim();
	if (!cleaned) return undefined;
	try {
		const parsed = new URL(cleaned);
		if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'ik.imagekit.io') {
			return parsed.href;
		}
	} catch {
		// Reject invalid or non-ImageKit URLs
	}
	return undefined;
}

export function setForegroundNotificationHandler(handler: ForegroundListener | null) {
	foregroundHandler = handler;
}

function dispatchForegroundBanner(banner: ForegroundPushBanner) {
	if (typeof window === 'undefined') return;
	const safeRoute = sanitizeInternalRoute(banner.route);
	const currentFull = `${window.location.pathname}${window.location.search}`;
	if (safeRoute && currentFull === safeRoute) return;

	if (foregroundHandler) {
		foregroundHandler({
			...banner,
			route: safeRoute,
			imageUrl: sanitizeNotificationImageUrl(banner.imageUrl)
		});
	}
}

export function bindNativePushWindowBridges() {
	if (typeof window === 'undefined' || !isNativeApp() || nativeWindowBridgesBound) return;
	nativeWindowBridgesBound = true;

	// Fired by MainActivity when a data-only FCM message arrives while app is open
	window.addEventListener('vibelive:fg-push', (event) => {
		try {
			const detail = (event as CustomEvent<string>).detail;
			if (!detail) return;
			const parsed = JSON.parse(detail) as Partial<ForegroundPushBanner>;
			dispatchForegroundBanner({
				title: parsed.title || 'VibeLive',
				body: parsed.body || 'New notification',
				route: sanitizeInternalRoute(parsed.route),
				imageUrl: sanitizeNotificationImageUrl(parsed.imageUrl),
				type: parsed.type || undefined
			});
		} catch {
			// Ignore malformed event payload
		}
	});

	// Fired by MainActivity when user taps notification while app is in background
	window.addEventListener('vibelive:open-route', (event) => {
		const rawRoute = (event as CustomEvent<string>).detail;
		if (typeof rawRoute === 'string' && rawRoute.trim() !== '') {
			void goto(sanitizeInternalRoute(rawRoute));
		}
	});
}

export function consumeNativePendingRoute(): string | null {
	if (typeof window === 'undefined' || !isNativeApp()) return null;
	const bridge = (window as Window & { VibeLiveNative?: VibeLiveNativeBridge }).VibeLiveNative;
	const rawRoute = bridge?.consumePendingRoute?.();
	if (typeof rawRoute === 'string' && rawRoute.trim() !== '') {
		return sanitizeInternalRoute(rawRoute);
	}
	return null;
}

async function syncTokenWithBackend(token: string, platform: 'android' | 'web') {
	const user = auth.currentUser;
	if (!user || !token) return;

	activeFcmToken = token;
	try {
		const idToken = await user.getIdToken();
		await apiFetch('/notifications/token', {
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
		await apiFetch('/notifications/token', {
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

export async function initPushNotificationsIfGranted() {
	if (typeof window === 'undefined' || !auth.currentUser) return;
	const status = await getNotificationPromptStatus();
	if (status === 'granted') {
		await requestAndInitPushNotifications();
	}
}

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

			// Fallback listeners in case a notification bypasses the custom service
			await FirebaseMessaging.addListener('notificationReceived', (event) => {
				const notif = event.notification;
				const data = (notif?.data ?? {}) as Record<string, string>;
				dispatchForegroundBanner({
					title: notif?.title || data.title || 'VibeLive',
					body: notif?.body || data.body || 'New notification',
					route: sanitizeInternalRoute(data.route),
					imageUrl: sanitizeNotificationImageUrl(data.image || notif?.image),
					type: data.type
				});
			});

			await FirebaseMessaging.addListener('notificationActionPerformed', (event) => {
				const data = (event.notification?.data ?? {}) as Record<string, string>;
				if (data.route) {
					void goto(sanitizeInternalRoute(data.route));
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
					void goto(sanitizeInternalRoute(event.data.route));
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

		onMessage(messaging, (payload) => {
			const data = payload.data ?? {};
			const targetRoute = sanitizeInternalRoute(data.route);
			const title = payload.notification?.title || data.title || 'VibeLive';
			const body = payload.notification?.body || data.body || '';
			const imageUrl = sanitizeNotificationImageUrl(data.image || payload.notification?.image);

			const currentFull = `${window.location.pathname}${window.location.search}`;
			if (currentFull === targetRoute) return;

			dispatchForegroundBanner({
				title,
				body,
				route: targetRoute,
				imageUrl,
				type: data.type
			});

			if (Notification.permission === 'granted') {
				const n = new Notification(title, {
					body,
					icon: imageUrl || '/vibe-live.webp',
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
