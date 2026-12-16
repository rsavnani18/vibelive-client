import { auth, rtdb } from '#lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { onValue, ref } from 'firebase/database';

let totalUnread = $state(0);
let initialized = false;

function ensureUnreadListener() {
	if (initialized || typeof window === 'undefined') return;
	initialized = true;

	let unsubInbox: (() => void) | null = null;

	onAuthStateChanged(auth, (user) => {
		if (unsubInbox) {
			unsubInbox();
			unsubInbox = null;
		}
		if (!user) {
			totalUnread = 0;
			return;
		}

		const inboxRef = ref(rtdb, `dm_inbox/${user.uid}`);
		unsubInbox = onValue(inboxRef, (snap) => {
			const val = snap.val() as Record<string, { unreadCount?: number }> | null;
			if (!val) {
				totalUnread = 0;
				return;
			}
			let sum = 0;
			for (const item of Object.values(val)) {
				sum += Number(item?.unreadCount ?? 0) || 0;
			}
			totalUnread = sum;
		});
	});
}

export function getUnreadMessagesCount(): number {
	ensureUnreadListener();
	return totalUnread;
}
