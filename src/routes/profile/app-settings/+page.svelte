<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth, db, rtdb } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import GeneralSettingsSection from '#lib/components/profile/app-settings/GeneralSettingsSection.svelte';
	import PrivacyHelpSection from '#lib/components/profile/app-settings/PrivacyHelpSection.svelte';
	import AppAccountSection from '#lib/components/profile/app-settings/AppAccountSection.svelte';
	import UserLogoutDialog from '#lib/components/profile/UserLogoutDialog.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
	import { ref, serverTimestamp, set } from 'firebase/database';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import { ChevronLeft, Loader2 } from '@lucide/svelte';

	const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.1';

	let isLoading = $state(true);
	let userId = $state('');
	let isLoggingOut = $state(false);
	let showLogoutDialog = $state(false);

	let stopListener: Unsubscribe | null = null;

	function cleanupListener() {
		if (stopListener) {
			stopListener();
			stopListener = null;
		}
	}

	async function forceLogout(suspended = false) {
		cleanupListener();
		await logoutUser();
		await goto(suspended ? '/login?suspended=1' : '/login', { replace: true });
	}

	async function initAppSettings(uid: string) {
		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(`${PUBLIC_API_BASE_URL}/auth/session`, {
				headers: { Authorization: `Bearer ${idToken}` }
			});

			const data = await res.json().catch(() => ({}));
			if (res.status === 403 && data?.code === 'ACCOUNT_SUSPENDED') {
				await forceLogout(true);
				return;
			}
			if (res.status === 401 || res.status === 403) {
				await forceLogout(false);
				return;
			}

			stopListener = onSnapshot(
				doc(db, 'users', uid),
				async (snap) => {
					if (!snap.exists()) {
						await forceLogout(false);
						return;
					}
					const d = snap.data();
					if (d.isBlocked === true || d.isActive === false) {
						await forceLogout(true);
						return;
					}
					userId = String(d.userId ?? '');
					isLoading = false;
				},
				() => {
					isLoading = false;
				}
			);
		} catch {
			isLoading = false;
		}
	}

	onMount(() => {
		const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
			unsubAuth();
			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}
			await initAppSettings(firebaseUser.uid);
		});

		return () => {
			unsubAuth();
			cleanupListener();
		};
	});

	function handleBack() {
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		void goto('/profile');
	}

	async function handleLogout() {
		if (isLoggingOut) return;
		isLoggingOut = true;

		try {
			const uid = auth.currentUser?.uid;
			cleanupListener();

			if (uid) {
				try {
					await set(ref(rtdb, `presence/${uid}`), {
						isOnline: false,
						lastSeen: serverTimestamp()
					});
				} catch {
					// Continue logout if presence write fails
				}
			}

			await logoutUser();

			try {
				sessionStorage.clear();
			} catch {
				// Ignore storage errors
			}

			void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
			showLogoutDialog = false;
			await goto('/login', { replace: true });
		} catch {
			isLoggingOut = false;
		}
	}
</script>

{#if isLoading}
	<div
		class="flex h-dvh w-full items-center justify-center bg-[#f8f5fb] text-zinc-900 dark:bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] dark:text-white"
	>
		<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
	</div>
{:else}
	<div
		class="relative h-dvh w-full overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
	>
		<!-- Sticky Top Bar -->
		<header
			class="sticky top-0 z-30 border-b border-pink-200/70 bg-white/95 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#220512]/92"
		>
			<div class="mx-auto flex w-full max-w-[460px] items-center justify-between">
				<button
					type="button"
					onclick={handleBack}
					aria-label="Back to My Account"
					class="flex h-10 w-10 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-pink-50 text-zinc-800 transition hover:bg-pink-100 active:scale-90 dark:bg-white/10 dark:text-white"
				>
					<ChevronLeft class="h-5 w-5 stroke-[2.4]" />
				</button>

				<h1 class="text-base font-extrabold tracking-tight text-zinc-900 dark:text-white">
					Settings
				</h1>

				<div class="h-10 w-10"></div>
			</div>
		</header>

		<!-- Scrollable Settings Content -->
		<main
			class="mx-auto flex w-full max-w-[460px] flex-col gap-4 px-4 pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]"
		>
			<GeneralSettingsSection />

			<PrivacyHelpSection {userId} />

			<AppAccountSection
				{isLoggingOut}
				onLogoutClick={() => (showLogoutDialog = true)}
			/>

			<!-- Build-time Version Footer (from client/package.json) -->
			<footer class="pt-3 pb-2 text-center">
				<p class="font-mono text-xs font-medium tracking-wider text-zinc-400 dark:text-pink-200/45">
					v{appVersion}
				</p>
			</footer>
		</main>
	</div>

	<UserLogoutDialog
		bind:open={showLogoutDialog}
		{isLoggingOut}
		onConfirm={handleLogout}
	/>
{/if}
