<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth, db } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import AvatarEditSection from '#lib/components/profile/settings/AvatarEditSection.svelte';
	import BasicInfoSection from '#lib/components/profile/settings/BasicInfoSection.svelte';
	import AccountSecuritySection from '#lib/components/profile/settings/AccountSecuritySection.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { doc, onSnapshot, Timestamp, type Unsubscribe } from 'firebase/firestore';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { ChevronLeft, Loader2, RefreshCw } from '@lucide/svelte';

	interface ProfileSettingsState {
		uid: string;
		userId: string;
		username: string;
		email: string;
		avatarUrl: string;
		gender: string;
		birthYear: number;
		city: string;
		bio: string;
		hasMpin: boolean;
		mpinEnabled: boolean;
		avatarUpdatedAt: string | null;
		usernameUpdatedAt: string | null;
		bioUpdatedAt: string | null;
		mpinUpdatedAt: string | null;
	}

	let settings = $state<ProfileSettingsState | null>(null);
	let isLoading = $state(true);
	let errorMsg = $state('');

	let stopListener: Unsubscribe | null = null;

	function toIsoString(val: unknown): string | null {
		if (!val) return null;
		if (val instanceof Timestamp) return val.toDate().toISOString();
		if (typeof val === 'object' && val !== null && 'toDate' in val) {
			return (val as { toDate: () => Date }).toDate().toISOString();
		}
		if (typeof val === 'string') return val;
		return null;
	}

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

	async function initSettings(uid: string) {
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
			if (!res.ok || !data?.verified) {
				throw new Error(data.error || 'Unable to verify your session.');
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

					const hasMpin = Boolean(d.hasMpin);
					const mpinEnabled =
						typeof d.mpinEnabled === 'boolean' ? d.mpinEnabled : hasMpin;

					settings = {
						uid: String(d.uid ?? uid),
						userId: String(d.userId ?? ''),
						username: String(d.username ?? ''),
						email: String(d.email ?? currentUser.email ?? ''),
						avatarUrl: String(d.avatarUrl ?? ''),
						gender: String(d.gender ?? ''),
						birthYear: Number(d.birthYear ?? 0),
						city: String(d.city ?? ''),
						bio: String(d.bio ?? ''),
						hasMpin,
						mpinEnabled,
						avatarUpdatedAt: toIsoString(d.avatarUpdatedAt),
						usernameUpdatedAt: toIsoString(d.usernameUpdatedAt),
						bioUpdatedAt: toIsoString(d.bioUpdatedAt),
						mpinUpdatedAt: toIsoString(d.mpinUpdatedAt)
					};
					isLoading = false;
				},
				() => {
					errorMsg = 'Unable to load profile settings. Please check your connection.';
					isLoading = false;
				}
			);
		} catch (err: unknown) {
			errorMsg =
				err instanceof Error ? err.message : 'Connection failed. Please check your internet.';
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
			await initSettings(firebaseUser.uid);
		});

		return () => {
			unsubAuth();
			cleanupListener();
		};
	});

	function handleBack() {
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		void goto('/profile/my-profile');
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
					aria-label="Back to My Profile"
					class="flex h-10 w-10 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-pink-50 text-zinc-800 transition hover:bg-pink-100 active:scale-90 dark:bg-white/10 dark:text-white"
				>
					<ChevronLeft class="h-5 w-5 stroke-[2.4]" />
				</button>

				<h1 class="text-base font-extrabold tracking-tight text-zinc-900 dark:text-white">
					Profile Settings
				</h1>

				<div class="h-10 w-10"></div>
			</div>
		</header>

		<!-- Scrollable Content -->
		<main
			class="mx-auto flex w-full max-w-[460px] flex-col gap-4 px-4 pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]"
		>
			{#if errorMsg && !settings}
				<div
					class="rounded-[24px] border border-rose-300/60 bg-white p-6 text-center shadow-lg dark:border-rose-400/30 dark:bg-[#230613]"
				>
					<p class="text-xs font-medium text-rose-600 dark:text-rose-200">{errorMsg}</p>
					<button
						type="button"
						onclick={() => auth.currentUser && initSettings(auth.currentUser.uid)}
						class="mt-4 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-5 text-xs font-bold text-white uppercase shadow-md active:scale-95"
					>
						<RefreshCw class="h-3.5 w-3.5" />
						Retry
					</button>
				</div>
			{:else if settings}
				<AvatarEditSection
					avatarUrl={settings.avatarUrl}
					username={settings.username}
					avatarUpdatedAt={settings.avatarUpdatedAt}
					onUpdated={(newUrl, updatedAt) => {
						if (settings) {
							settings = { ...settings, avatarUrl: newUrl, avatarUpdatedAt: updatedAt };
						}
					}}
				/>

				<BasicInfoSection
					userId={settings.userId}
					username={settings.username}
					gender={settings.gender}
					birthYear={settings.birthYear}
					city={settings.city}
					bio={settings.bio}
					usernameUpdatedAt={settings.usernameUpdatedAt}
					bioUpdatedAt={settings.bioUpdatedAt}
					onUsernameUpdated={(nextName, updatedAt) => {
						if (settings) {
							settings = { ...settings, username: nextName, usernameUpdatedAt: updatedAt };
						}
					}}
					onBioUpdated={(nextBio, updatedAt) => {
						if (settings) {
							settings = { ...settings, bio: nextBio, bioUpdatedAt: updatedAt };
						}
					}}
				/>

				<AccountSecuritySection
					email={settings.email}
					hasMpin={settings.hasMpin}
					mpinEnabled={settings.mpinEnabled}
					mpinUpdatedAt={settings.mpinUpdatedAt}
					onMpinConfigured={(updatedAt) => {
						if (settings) {
							settings = {
								...settings,
								hasMpin: true,
								mpinEnabled: true,
								mpinUpdatedAt: updatedAt
							};
						}
					}}
					onMpinToggled={(enabled) => {
						if (settings) {
							settings = { ...settings, mpinEnabled: enabled };
						}
					}}
				/>
			{/if}
		</main>
	</div>
{/if}
