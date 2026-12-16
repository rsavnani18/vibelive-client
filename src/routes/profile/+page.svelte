<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth, db, rtdb } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import { syncBackendBadgeStyles } from '#lib/stores/levelBadges.svelte';
	import BottomNav from '#lib/components/layout/BottomNav.svelte';
	import UpdateLocation from '#lib/components/layout/UpdateLocation.svelte';
	import ProfileHeader from '#lib/components/profile/ProfileHeader.svelte';
	import UserSocial from '#lib/components/profile/UserSocial.svelte';
	import UserBalances from '#lib/components/profile/UserBalances.svelte';
	import UserStates from '#lib/components/profile/UserStates.svelte';
	import UserAccounts from '#lib/components/profile/UserAccounts.svelte';
	import UserLogoutDialog from '#lib/components/profile/UserLogoutDialog.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
	import { ref, serverTimestamp, set } from 'firebase/database';
	import { Haptics, NotificationType } from '@capacitor/haptics';
	import { Loader2, RefreshCw } from '@lucide/svelte';

	interface LiveProfileData {
		uid: string;
		userId: string;
		username: string;
		avatarUrl: string;
		gender: string;
		richLevel: number;
		charmLevel: number;
		city: string;
		country: string;
		walletBalance: number;
		earningsBalance: number;
		friendsCount: number;
		followingCount: number;
		followerCount: number;
		frameId: string;
		isProfileComplete: boolean;
		isBlocked: boolean;
		isActive: boolean;
	}

	let profile = $state<LiveProfileData | null>(null);
	let isLoading = $state(true);
	let isLoggingOut = $state(false);
	let showLogoutDialog = $state(false);
	let errorMsg = $state('');

	let stopProfileListener: Unsubscribe | null = null;

	function cleanupListener() {
		if (stopProfileListener) {
			stopProfileListener();
			stopProfileListener = null;
		}
	}

	async function forceLogoutToLogin(suspended = false) {
		cleanupListener();
		await logoutUser();
		await goto(suspended ? '/login?suspended=1' : '/login', { replace: true });
	}

	async function verifyAndSubscribe(uid: string) {
		isLoading = true;
		errorMsg = '';
		cleanupListener();

		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		try {
			// Step 1: Verify Firebase ID token & account status with Go Backend
			const idToken = await currentUser.getIdToken();
			const res = await fetch(`${PUBLIC_API_BASE_URL}/auth/session`, {
				method: 'GET',
				headers: {
					Authorization: `Bearer ${idToken}`
				}
			});

			const data = await res.json().catch(() => ({}));

			if (res.status === 403 && data?.code === 'ACCOUNT_SUSPENDED') {
				await forceLogoutToLogin(true);
				return;
			}

			if (res.status === 401 || res.status === 403) {
				await forceLogoutToLogin(false);
				return;
			}

			if (!res.ok || !data?.verified) {
				throw new Error(data.error || 'Unable to verify your session.');
			}

			if (!data.isProfileComplete) {
				await goto('/onboarding', { replace: true });
				return;
			}

			void syncBackendBadgeStyles();

			// Step 2: Backend verified -> Stream owner's own document in real time via Client SDK
			stopProfileListener = onSnapshot(
				doc(db, 'users', uid),
				async (snap) => {
					if (!snap.exists()) {
						await forceLogoutToLogin(false);
						return;
					}

					const d = snap.data();

					if (d.isBlocked === true || d.isActive === false) {
						await forceLogoutToLogin(true);
						return;
					}

					if (!d.isProfileComplete) {
						cleanupListener();
						await goto('/onboarding', { replace: true });
						return;
					}

					profile = {
						uid: String(d.uid ?? uid),
						userId: String(d.userId ?? ''),
						username: String(d.username ?? ''),
						avatarUrl: String(d.avatarUrl ?? ''),
						gender: String(d.gender ?? ''),
						richLevel: Number(d.richLevel ?? 0),
						charmLevel: Number(d.charmLevel ?? 0),
						city: String(d.city ?? ''),
						country: String(d.country ?? ''),
						walletBalance: Number(d.walletBalance ?? 0),
						earningsBalance: Number(d.earningsBalance ?? 0),
						friendsCount: Number(d.friendsCount ?? 0),
						followingCount: Number(d.followingCount ?? 0),
						followerCount: Number(d.followerCount ?? 0),
						frameId: String(d.frameId ?? ''),
						isProfileComplete: Boolean(d.isProfileComplete),
						isBlocked: Boolean(d.isBlocked),
						isActive: Boolean(d.isActive ?? true)
					};
					isLoading = false;
				},
				() => {
					errorMsg = 'Unable to sync your profile data. Please check your connection.';
					isLoading = false;
				}
			);
		} catch (err: unknown) {
			errorMsg =
				err instanceof Error ? err.message : 'Unable to connect. Please check your internet.';
			isLoading = false;
		}
	}

	onMount(() => {
		const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
			unsubscribeAuth();
			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}
			await verifyAndSubscribe(firebaseUser.uid);
		});

		return () => {
			unsubscribeAuth();
			cleanupListener();
		};
	});

	async function handleLogout() {
		if (isLoggingOut) return;
		isLoggingOut = true;
		errorMsg = '';

		try {
			const uid = auth.currentUser?.uid ?? profile?.uid;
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

			try {
				await Haptics.notification({ type: NotificationType.Success });
			} catch {
				// Browser fallback
			}

			showLogoutDialog = false;
			await goto('/login', { replace: true });
		} catch (err: unknown) {
			errorMsg = err instanceof Error ? err.message : 'Logout failed. Please try again.';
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
	<!-- Hidden Background Location Sync -->
	<UpdateLocation />

	<div
		class="relative h-dvh w-full overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
	>
		<!-- Ambient Glow (Dark Mode) -->
		<div
			class="pointer-events-none fixed top-10 left-1/2 hidden h-64 w-64 -translate-x-1/2 rounded-full bg-[#ff2e93]/20 blur-[75px] dark:block"
		></div>

		<!-- Scrollable Inner Content -->
		<div
			class="relative z-10 mx-auto flex w-full max-w-[460px] flex-col px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[calc(7.5rem+env(safe-area-inset-bottom))]"
		>
			<!-- Top Title -->
			<header class="mb-4 flex items-center justify-between px-1">
				<h1 class="text-xl font-black tracking-tight text-zinc-900 dark:text-white">My Account</h1>
			</header>

			<!-- Main Profile Stack -->
			<main class="flex flex-col gap-3.5">
				{#if errorMsg && !profile}
					<div
						class="rounded-[24px] border border-rose-300/60 bg-white/95 p-6 text-center shadow-lg dark:border-rose-400/30 dark:bg-[#230613]/92"
					>
						<p class="text-xs font-medium text-rose-600 dark:text-rose-200">{errorMsg}</p>
						<button
							type="button"
							onclick={() => auth.currentUser && verifyAndSubscribe(auth.currentUser.uid)}
							class="mt-4 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-5 text-xs font-bold tracking-wider text-white uppercase shadow-md active:scale-95"
						>
							<RefreshCw class="h-3.5 w-3.5" />
							Retry
						</button>
					</div>
				{:else if profile}
					<ProfileHeader
						avatarUrl={profile.avatarUrl}
						username={profile.username}
						userId={profile.userId}
						gender={profile.gender}
						richLevel={profile.richLevel}
						charmLevel={profile.charmLevel}
						city={profile.city}
						country={profile.country}
						frameId={profile.frameId}
					/>

					<UserSocial
						friendsCount={profile.friendsCount}
						followingCount={profile.followingCount}
						followerCount={profile.followerCount}
					/>

					<UserBalances
						diamonds={profile.walletBalance}
						beans={profile.earningsBalance}
					/>

					<UserStates />

					{#if errorMsg}
						<div
							role="alert"
							class="rounded-2xl border border-rose-400/30 bg-rose-50 px-3 py-2 text-center text-xs font-medium text-rose-600 dark:bg-rose-950/70 dark:text-rose-200"
						>
							{errorMsg}
						</div>
					{/if}

					<UserAccounts
						unreadMessages={0}
						{isLoggingOut}
						onLogoutClick={() => (showLogoutDialog = true)}
					/>
				{/if}
			</main>
		</div>
	</div>

	<BottomNav />

	<!-- Root-level Logout Dialog (Always above BottomNav) -->
	<UserLogoutDialog
		bind:open={showLogoutDialog}
		{isLoggingOut}
		onConfirm={handleLogout}
	/>
{/if}
