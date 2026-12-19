import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
	GoogleAuthProvider,
	signInWithCredential,
	signInWithPopup,
	signInWithCustomToken,
	signOut
} from 'firebase/auth';
import { auth } from './firebase';
import { unregisterPushToken } from './notifications';

// Platform helper (true = Android/iOS Capacitor, false = Web Browser)
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

// 1. Unified Google Login (Web Popup vs Android Native Popup)
export async function loginWithGoogle() {
	if (isNativeApp()) {
		// Native Android Google Sign-In sheet
		const result = await FirebaseAuthentication.signInWithGoogle();
		const idToken = result.credential?.idToken;
		if (!idToken) {
			throw new Error('Native Google Sign-In failed to return ID token');
		}
		// Sync native session into Firebase JS SDK (for Firestore, RTDB & Go API token)
		const credential = GoogleAuthProvider.credential(idToken);
		return await signInWithCredential(auth, credential);
	} else {
		// Standard Web Browser Popup
		const provider = new GoogleAuthProvider();
		return await signInWithPopup(auth, provider);
	}
}

// 2. Custom Login via 9-Digit UserID + 6-Digit MPIN (using Custom Token from Go backend)
export async function loginWithMpinCustomToken(customToken: string) {
	return await signInWithCustomToken(auth, customToken);
}

// 3. Unified Logout (clears active party session + push token + both Native and JS sessions)
export async function logoutUser() {
	try {
		const { partySession } = await import('#lib/stores/partySession.svelte');
		await partySession.cleanupBeforeLogout();
	} catch {
		// Best-effort party cleanup before signOut
	}
	await unregisterPushToken();
	if (isNativeApp()) {
		await FirebaseAuthentication.signOut();
	}
	await signOut(auth);
}
