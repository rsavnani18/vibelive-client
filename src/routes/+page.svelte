<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth, rtdb } from '#lib/firebase';
	import { isNativeApp, logoutUser } from '#lib/auth';
	import { onAuthStateChanged, type User } from 'firebase/auth';
	import { onDisconnect, ref, serverTimestamp as rtdbTimestamp, set } from 'firebase/database';
	import { Geolocation } from '@capacitor/geolocation';
	import { StatusBar, Style } from '@capacitor/status-bar';
	import { Loader2, RefreshCw } from '@lucide/svelte';
	import { Button } from '#lib/components/ui/button';

	let statusText = $state('Initializing secure session...');
	let fatalError = $state('');

	async function configureNativeShell() {
		if (!isNativeApp()) return;
		try {
			await StatusBar.setStyle({ style: Style.Dark });
			await StatusBar.setBackgroundColor({ color: '#2a0715' });
		} catch {
			// Ignore on unsupported devices
		}
	}

	async function activatePresence(uid: string) {
		try {
			const presenceRef = ref(rtdb, `presence/${uid}`);
			await onDisconnect(presenceRef).set({
				isOnline: false,
				lastSeen: rtdbTimestamp()
			});
			await set(presenceRef, {
				isOnline: true,
				lastSeen: rtdbTimestamp()
			});
		} catch {
			// Non-blocking background task
		}
	}

	async function syncBackgroundLocationIfPermitted(idToken: string) {
		try {
			let lat: number | null = null;
			let lng: number | null = null;

			if (isNativeApp()) {
				const perm = await Geolocation.checkPermissions();
				if (perm.location === 'granted' || perm.coarseLocation === 'granted') {
					const pos = await Geolocation.getCurrentPosition({
						enableHighAccuracy: false,
						timeout: 6000
					});
					lat = pos.coords.latitude;
					lng = pos.coords.longitude;
				}
			} else if (
				typeof navigator !== 'undefined' &&
				'permissions' in navigator &&
				'geolocation' in navigator
			) {
				const permStatus = await navigator.permissions.query({
					name: 'geolocation' as PermissionName
				});
				if (permStatus.state === 'granted') {
					const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
						navigator.geolocation.getCurrentPosition(resolve, reject, {
							enableHighAccuracy: false,
							timeout: 6000
						});
					});
					lat = pos.coords.latitude;
					lng = pos.coords.longitude;
				}
			}

			if (lat !== null && lng !== null) {
				await fetch(`${PUBLIC_API_BASE_URL}/user/update-user-location`, {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						Authorization: `Bearer ${idToken}`
					},
					body: JSON.stringify({ lat, lng })
				});
			}
		} catch {
			// Strictly non-blocking
		}
	}

	async function bootstrapAuthenticatedUser(firebaseUser: User) {
		statusText = 'Syncing your profile...';

		try {
			const idToken = await firebaseUser.getIdToken();
			const res = await fetch(`${PUBLIC_API_BASE_URL}/auth/sync`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				}
			});

			const data = await res.json().catch(() => ({}));

			if (res.status === 403 && data?.code === 'ACCOUNT_SUSPENDED') {
				await logoutUser();
				await goto('/login?suspended=1', { replace: true });
				return;
			}

			if (res.status === 401 || res.status === 403) {
				await logoutUser();
				await goto('/login', { replace: true });
				return;
			}

			if (!res.ok || !data?.user) {
				throw new Error(data.error || 'Unable to verify your account right now.');
			}

			if (data.user.isBlocked || !data.user.isActive) {
				await logoutUser();
				await goto('/login?suspended=1', { replace: true });
				return;
			}

			void activatePresence(firebaseUser.uid);
			void syncBackgroundLocationIfPermitted(idToken);

			if (data.user.isProfileComplete) {
				await goto('/home', { replace: true });
			} else {
				await goto('/onboarding', { replace: true });
			}
		} catch (err: unknown) {
			fatalError =
				err instanceof Error ? err.message : 'Connection failed. Please check your network.';
		}
	}

	function retryBootstrap() {
		fatalError = '';
		statusText = 'Reconnecting...';
		const current = auth.currentUser;
		if (current) {
			void bootstrapAuthenticatedUser(current);
		} else {
			void goto('/login', { replace: true });
		}
	}

	onMount(() => {
		void configureNativeShell();

		let handled = false;
		const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
			if (handled) return;
			handled = true;
			unsubscribe();

			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}

			await bootstrapAuthenticatedUser(firebaseUser);
		});

		return () => {
			unsubscribe();
		};
	});
</script>

<div
	class="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_22%,#5b1030_0%,#2d0717_50%,#130209_100%)] px-6 text-white select-none"
>
	<div
		class="pointer-events-none absolute top-1/3 left-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ff2e93]/20 blur-[80px]"
	></div>

	<div class="relative z-10 flex flex-col items-center text-center">
		<div class="inline-flex items-center gap-1.5">
			<h1 class="text-5xl font-black tracking-tight">
				<span class="text-white">Vibe</span><span
					class="bg-gradient-to-r from-[#ff2e93] via-[#ff4da6] to-[#ff85c8] bg-clip-text text-transparent"
					>Live</span
				>
			</h1>
			<span class="mt-2 h-2.5 w-2.5 animate-pulse rounded-full bg-[#ff2e93] shadow-[0_0_12px_#ff2e93]"
			></span>
		</div>

		<p class="mt-2 text-xs font-medium tracking-[0.16em] text-pink-200/70">
			Where Every Voice Finds Its Vibe
		</p>

		{#if fatalError}
			<div
				class="mt-8 w-full max-w-xs rounded-2xl border border-rose-400/30 bg-[#230613]/90 p-4 shadow-xl backdrop-blur-xl"
			>
				<p class="text-xs font-medium text-rose-200">{fatalError}</p>
				<Button
					type="button"
					onclick={retryBootstrap}
					class="mt-3 h-10 w-full rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] text-xs font-bold tracking-wider text-white uppercase"
				>
					<RefreshCw class="mr-2 h-3.5 w-3.5" />
					Try Again
				</Button>
			</div>
		{:else}
			<div class="mt-10 flex items-center gap-2.5 text-xs font-medium text-pink-200/75">
				<Loader2 class="h-4 w-4 animate-spin text-[#ff2e93]" />
				<span>{statusText}</span>
			</div>
		{/if}
	</div>
</div>
