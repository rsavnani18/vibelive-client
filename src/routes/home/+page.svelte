<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import Navbar, { type NavTab } from '#lib/components/layout/Navbar.svelte';
	import HorizontalTabs, { type TabPanel } from '#lib/components/layout/HorizontalTabs.svelte';
	import BottomNav from '#lib/components/layout/BottomNav.svelte';
	import PopularParty from '#lib/components/home/popularParty.svelte';
	import FollowingParty from '#lib/components/home/FollowingParty.svelte';
	import NearByParty from '#lib/components/home/NearByParty.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { Loader2, RefreshCw } from '@lucide/svelte';
	import { Button } from '#lib/components/ui/button';

	interface UserProfile {
		uid: string;
		userId: string;
		username: string;
		avatarUrl: string;
		city?: string;
		country?: string;
		lat?: number;
		lng?: number;
		richLevel: number;
		charmLevel: number;
		isProfileComplete: boolean;
		isBlocked: boolean;
	}

	const tabs: NavTab[] = [
		{ id: 'popular', label: 'Popular' },
		{ id: 'following', label: 'Following' },
		{ id: 'nearby', label: 'Near By' }
	];

	let activeTabIndex = $state(0);
	let user = $state<UserProfile | null>(null);
	let isCheckingSession = $state(true);
	let errorMsg = $state('');

	let panels = $derived<TabPanel[]>([
		{ id: 'popular', component: PopularParty, props: { user } },
		{ id: 'following', component: FollowingParty, props: { user } },
		{ id: 'nearby', component: NearByParty, props: { user } }
	]);

	async function syncSession() {
		isCheckingSession = true;
		errorMsg = '';

		const firebaseUser = auth.currentUser;
		if (!firebaseUser) {
			await goto('/login', { replace: true });
			return;
		}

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
			if (res.status === 401 || res.status === 403 || data?.user?.isBlocked) {
				await logoutUser();
				await goto('/login', { replace: true });
				return;
			}

			if (!res.ok || !data?.user) {
				throw new Error(data.error || 'Unable to verify session.');
			}

			if (!data.user.isProfileComplete) {
				await goto('/onboarding', { replace: true });
				return;
			}

			user = data.user;
		} catch (err: unknown) {
			errorMsg =
				err instanceof Error ? err.message : 'Connection failed. Please check your internet.';
		} finally {
			isCheckingSession = false;
		}
	}

	onMount(() => {
		const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
			unsubscribe();

			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}

			await syncSession();
		});

		return () => unsubscribe();
	});
</script>

{#if isCheckingSession}
	<div
		class="flex h-dvh w-full items-center justify-center bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] text-white"
	>
		<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
	</div>
{:else if errorMsg && !user}
	<div
		class="flex h-dvh w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] px-6 text-center text-white"
	>
		<div
			class="w-full max-w-xs rounded-[26px] border border-rose-400/30 bg-[#230613]/92 p-6 shadow-xl backdrop-blur-xl"
		>
			<p class="text-xs font-medium text-rose-200">{errorMsg}</p>
			<Button
				type="button"
				onclick={syncSession}
				class="mt-4 h-10 w-full rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] text-xs font-bold tracking-wider text-white uppercase"
			>
				<RefreshCw class="mr-2 h-3.5 w-3.5" />
				Retry
			</Button>
		</div>
	</div>
{:else}
	<div
		class="relative flex h-dvh w-full flex-col overflow-hidden bg-[radial-gradient(circle_at_50%_14%,#5b1030_0%,#2d0717_48%,#130209_100%)] text-white"
	>
		<!-- Ambient Background Glow -->
		<div
			class="pointer-events-none absolute top-16 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-[#ff2e93]/18 blur-[75px]"
		></div>

		<!-- Fixed Top Header (Tabs Left + Search Right) -->
		<Navbar {tabs} bind:activeIndex={activeTabIndex} />

		<!-- Horizontal Swipeable Tab Content -->
		<HorizontalTabs {panels} bind:activeIndex={activeTabIndex} />

		<!-- Persistent Native Bottom Dock -->
		<BottomNav />
	</div>
{/if}
