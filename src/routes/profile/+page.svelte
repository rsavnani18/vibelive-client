<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { apiFetch } from '#lib/apiConfig';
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
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import { BadgeCheck, ChevronRight, Loader2, RefreshCw, Store } from '@lucide/svelte';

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
		isSeller: boolean;
		sellerBalance: number;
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

	function formatSellerNumber(val: number): string {
		return new Intl.NumberFormat('en-IN').format(Math.max(0, Math.floor(val || 0)));
	}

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

	async function openSellerWallet() {
		try {
			await Haptics.impact({ style: ImpactStyle.Light });
		} catch {
			// Browser fallback
		}
		await goto('/profile/seller-wallet');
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
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch(`/auth/session`, {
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
						isSeller: Boolean(d.isSeller ?? d.IsSeller ?? false),
						sellerBalance: Number(d.sellerBalance ?? d.SellerBalance ?? 0),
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
	<UpdateLocation />

	<div
		class="relative h-dvh w-full overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
	>
		<div
			class="pointer-events-none fixed top-10 left-1/2 hidden h-64 w-64 -translate-x-1/2 rounded-full bg-[#ff2e93]/20 blur-[75px] dark:block"
		></div>

		<div
			class="relative z-10 mx-auto flex w-full max-w-[460px] flex-col px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[calc(7.5rem+env(safe-area-inset-bottom))]"
		>
			<header class="mb-4 flex items-center justify-between px-1">
				<h1 class="text-xl font-black tracking-tight text-zinc-900 dark:text-white">My Account</h1>
			</header>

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

					{#if profile.isSeller}
						<!-- Official Diamonds Seller Balance Card (Strictly visible only when isSeller = true) -->
						<button
							type="button"
							onclick={openSellerWallet}
							class="relative flex w-full cursor-pointer touch-manipulation items-center justify-between overflow-hidden rounded-[24px] border border-violet-300/60 bg-gradient-to-r from-[#4c1d95] via-[#7e22ce] to-[#db2777] p-4 text-left text-white shadow-[0_14px_34px_rgba(126,34,206,0.3)] transition active:scale-[0.985]"
						>
							<div
								class="pointer-events-none absolute -top-8 -right-8 h-28 w-28 rounded-full bg-white/15 blur-xl"
							></div>

							<div class="relative z-10 min-w-0 flex-1">
								<div class="flex items-center gap-2">
									<span
										class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm"
									>
										<Store class="h-4 w-4 text-amber-200" />
									</span>
									<span class="text-xs font-extrabold tracking-wide text-white/95">
										Seller Balance
									</span>
									<span
										class="inline-flex items-center gap-0.5 rounded-full bg-white/20 px-2 py-0.5 text-[9.5px] font-bold text-amber-200"
									>
										<BadgeCheck class="h-3 w-3" />
										Official
									</span>
								</div>

								<p class="mt-2.5 truncate text-2xl font-black tracking-tight text-white tabular-nums">
									{formatSellerNumber(profile.sellerBalance)}
								</p>
								<p class="mt-0.5 text-[11px] font-medium text-white/80">
									Transfer diamonds to users &bull; View ledger
								</p>
							</div>

							<span
								class="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm"
							>
								<ChevronRight class="h-5 w-5" />
							</span>
						</button>
					{/if}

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

	<UserLogoutDialog
		bind:open={showLogoutDialog}
		{isLoggingOut}
		onConfirm={handleLogout}
	/>
{/if}
