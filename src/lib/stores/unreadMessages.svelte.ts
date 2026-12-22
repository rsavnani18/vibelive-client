import { auth, rtdb } from '#lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { onValue, ref } from 'firebase/database';

let dmUnread = $state(0);
let systemUnread = $state(0);
let initialized = false;

function ensureUnreadListener() {
	if (initialized || typeof window === 'undefined') return;
	initialized = true;

	let unsubInbox: (() => void) | null = null;
	let unsubSystemInbox: (() => void) | null = null;

	onAuthStateChanged(auth, (user) => {
		if (unsubInbox) {
			unsubInbox();
			unsubInbox = null;
		}
		if (unsubSystemInbox) {
			unsubSystemInbox();
			unsubSystemInbox = null;
		}
		if (!user) {
			dmUnread = 0;
			systemUnread = 0;
			return;
		}

		const inboxRef = ref(rtdb, `dm_inbox/${user.uid}`);
		unsubInbox = onValue(inboxRef, (snap) => {
			const val = snap.val() as Record<string, { unreadCount?: number }> | null;
			if (!val) {
				dmUnread = 0;
				return;
			}
			let sum = 0;
			for (const item of Object.values(val)) {
				sum += Number(item?.unreadCount ?? 0) || 0;
			}
			dmUnread = sum;
		});

		const sysInboxRef = ref(rtdb, `system_inbox/${user.uid}`);
		unsubSystemInbox = onValue(sysInboxRef, (snap) => {
			const val = snap.val() as { unreadCount?: number } | null;
			systemUnread = Math.max(0, Number(val?.unreadCount ?? 0) || 0);
		});
	});
}

export function getUnreadMessagesCount(): number {
	ensureUnreadListener();
	return dmUnread + systemUnread;
}
