<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth, db } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import { syncBackendBadgeStyles } from '#lib/stores/levelBadges.svelte';
	import AvatarFrame from '#lib/components/profile/AvatarFrame.svelte';
	import RichLevelBadge from '#lib/components/profile/RichLevelBadge.svelte';
	import CharmLevelBadge from '#lib/components/profile/CharmLevelBadge.svelte';
	import GiftReceivedPreview, {
		type ReceivedGiftItem
	} from '#lib/components/profile/GiftReceivedPreview.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import {
		collection,
		doc,
		limit,
		onSnapshot,
		orderBy,
		query,
		type Unsubscribe
	} from 'firebase/firestore';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import {
		Check,
		ChevronLeft,
		Copy,
		Image as ImageIcon,
		Loader2,
		MapPin,
		Mars,
		Pencil,
		RefreshCw,
		Trophy,
		Venus
	} from '@lucide/svelte';

	interface MyProfileOverview {
		uid: string;
		userId: string;
		username: string;
		avatarUrl: string;
		gender: string;
		birthYear: number;
		bio: string;
		country: string;
		richLevel: number;
		charmLevel: number;
		friendsCount: number;
		followingCount: number;
		followerCount: number;
		frameId: string;
		isProfileComplete: boolean;
		isBlocked: boolean;
		isActive: boolean;
	}

	const currentYear = new Date().getFullYear();
	const tabs = [
		{ id: 'info', label: 'Info' },
		{ id: 'posts', label: 'Posts' }
	] as const;

	let profile = $state<MyProfileOverview | null>(null);
	let receivedGifts = $state<ReceivedGiftItem[]>([]);
	let isLoading = $state(true);
	let errorMsg = $state('');
	let copiedId = $state(false);
	let isScrolled = $state(false);

	// Horizontal swipe state for Info / Posts tabs
	let activeTab = $state(0);
	let swipeViewportEl = $state<HTMLDivElement | null>(null);
	let dragOffset = $state(0);
	let isDragging = $state(false);
	let swipeAxis = $state<'horizontal' | 'vertical' | null>(null);

	let startX = 0;
	let startY = 0;
	let startTime = 0;
	let isMouseDown = false;

	let stopProfileListener: Unsubscribe | null = null;
	let stopGiftsListener: Unsubscribe | null = null;

	let userAge = $derived(
		profile && profile.birthYear >= 1920 ? currentYear - profile.birthYear : null
	);
	let isFemale = $derived(profile?.gender?.toLowerCase() === 'female');
	let isMale = $derived(profile?.gender?.toLowerCase() === 'male');

	function triggerHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function formatCount(val: number): string {
		if (!val) return '0';
		return new Intl.NumberFormat('en-US', {
			notation: 'compact',
			maximumFractionDigits: 1
		}).format(val);
	}

	function cleanupListeners() {
		if (stopProfileListener) {
			stopProfileListener();
			stopProfileListener = null;
		}
		if (stopGiftsListener) {
			stopGiftsListener();
			stopGiftsListener = null;
		}
	}

	async function forceLogoutToLogin(suspended = false) {
		cleanupListeners();
		await logoutUser();
		await goto(suspended ? '/login?suspended=1' : '/login', { replace: true });
	}

	async function verifyAndSubscribe(uid: string) {
		isLoading = true;
		errorMsg = '';
		cleanupListeners();

		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		try {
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
				throw new Error(data.error || 'Unable to verify session.');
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
						cleanupListeners();
						await goto('/onboarding', { replace: true });
						return;
					}

					profile = {
						uid: String(d.uid ?? uid),
						userId: String(d.userId ?? ''),
						username: String(d.username ?? ''),
						avatarUrl: String(d.avatarUrl ?? ''),
						gender: String(d.gender ?? ''),
						birthYear: Number(d.birthYear ?? 0),
						bio: String(d.bio ?? ''),
						country: String(d.country ?? ''),
						richLevel: Number(d.richLevel ?? 0),
						charmLevel: Number(d.charmLevel ?? 0),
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
					errorMsg = 'Unable to load your profile. Please check your internet connection.';
					isLoading = false;
				}
			);

			const giftsQuery = query(
				collection(db, 'users', uid, 'received_gifts'),
				orderBy('count', 'desc'),
				limit(8)
			);
			stopGiftsListener = onSnapshot(
				giftsQuery,
				(snapshot) => {
					receivedGifts = snapshot.docs
						.map((docSnap) => {
							const g = docSnap.data();
							return {
								id: docSnap.id,
								name: String(g.name ?? 'Gift'),
								imageUrl: String(g.imageUrl ?? ''),
								count: Number(g.count ?? 0)
							};
						})
						.filter((item) => item.count > 0);
				},
				() => {
					receivedGifts = [];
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
			cleanupListeners();
		};
	});

	function handleBack() {
		triggerHaptic(ImpactStyle.Light);
		void goto('/profile');
	}

	function handleOpenSettings() {
		triggerHaptic(ImpactStyle.Light);
		void goto('/profile/my-profile/profile-settings');
	}

	function navigateTo(href: string) {
		triggerHaptic(ImpactStyle.Light);
		void goto(href);
	}

	async function handleCopyId() {
		if (!profile?.userId) return;
		triggerHaptic(ImpactStyle.Light);
		try {
			await navigator.clipboard.writeText(profile.userId);
			copiedId = true;
			setTimeout(() => {
				copiedId = false;
			}, 1800);
		} catch {
			// Clipboard unavailable
		}
	}

	function handlePageScroll(e: Event) {
		const el = e.currentTarget as HTMLDivElement;
		isScrolled = el.scrollTop > 165;
	}

	function selectTab(index: number) {
		if (activeTab === index) return;
		activeTab = index;
		triggerHaptic(ImpactStyle.Light);
	}

	function beginSwipe(x: number, y: number) {
		startX = x;
		startY = y;
		startTime = Date.now();
		swipeAxis = null;
		dragOffset = 0;
		isDragging = true;
	}

	function moveSwipe(x: number, y: number) {
		if (!isDragging) return;
		const dx = x - startX;
		const dy = y - startY;

		if (swipeAxis === null) {
			if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
			swipeAxis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
		}

		if (swipeAxis !== 'horizontal') return;

		const atStartEdge = activeTab === 0 && dx > 0;
		const atEndEdge = activeTab === tabs.length - 1 && dx < 0;
		dragOffset = atStartEdge || atEndEdge ? dx * 0.25 : dx;
	}

	function endSwipe() {
		if (!isDragging) return;

		const width = swipeViewportEl?.clientWidth || window.innerWidth || 360;
		const elapsed = Math.max(1, Date.now() - startTime);
		const velocity = Math.abs(dragOffset) / elapsed;

		const passedDistance = Math.abs(dragOffset) > width * 0.22;
		const passedFlick = Math.abs(dragOffset) > 36 && velocity > 0.35;

		if (swipeAxis === 'horizontal' && (passedDistance || passedFlick)) {
			if (dragOffset < 0 && activeTab < tabs.length - 1) {
				activeTab += 1;
				triggerHaptic(ImpactStyle.Light);
			} else if (dragOffset > 0 && activeTab > 0) {
				activeTab -= 1;
				triggerHaptic(ImpactStyle.Light);
			}
		}

		dragOffset = 0;
		isDragging = false;
		swipeAxis = null;
	}

	function handleTouchStart(e: TouchEvent) {
		if (e.touches.length !== 1) return;
		beginSwipe(e.touches[0].clientX, e.touches[0].clientY);
	}

	function handleTouchMove(e: TouchEvent) {
		if (e.touches.length !== 1) return;
		moveSwipe(e.touches[0].clientX, e.touches[0].clientY);
	}

	function handleMouseDown(e: MouseEvent) {
		if (e.button !== 0) return;
		isMouseDown = true;
		beginSwipe(e.clientX, e.clientY);
	}

	function handleMouseMove(e: MouseEvent) {
		if (!isMouseDown) return;
		moveSwipe(e.clientX, e.clientY);
	}

	function handleMouseUp() {
		if (!isMouseDown) return;
		isMouseDown = false;
		endSwipe();
	}
</script>

{#if isLoading}
	<div
		class="flex h-dvh w-full items-center justify-center bg-[#f8f5fb] text-zinc-900 dark:bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] dark:text-white"
	>
		<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
	</div>
{:else if errorMsg && !profile}
	<div
		class="flex h-dvh w-full flex-col items-center justify-center bg-[#f8f5fb] px-6 text-center text-zinc-900 dark:bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] dark:text-white"
	>
		<div
			class="w-full max-w-xs rounded-[24px] border border-rose-300/60 bg-white p-6 shadow-lg dark:border-rose-400/30 dark:bg-[#230613]"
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
	</div>
{:else if profile}
	<div
		onscroll={handlePageScroll}
		class="relative h-dvh w-full overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[#130209] dark:text-white"
	>
		<!-- Floating / Sticky Top Action Bar -->
		<header
			class="pointer-events-none fixed inset-x-0 top-0 z-40 transition-all duration-200 {isScrolled
				? 'border-b border-pink-200/70 bg-white/95 shadow-sm backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#220512]/95'
				: 'bg-transparent'}"
		>
			<div
				class="mx-auto flex w-full max-w-[480px] items-center justify-between gap-3 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-2.5"
			>
				<!-- Left: Back Button -> /profile -->
				<button
					type="button"
					onclick={handleBack}
					aria-label="Back to account"
					class="pointer-events-auto flex h-10 w-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full transition active:scale-90 {isScrolled
						? 'bg-pink-50 text-zinc-800 hover:bg-pink-100 dark:bg-white/10 dark:text-white'
						: 'bg-black/40 text-white backdrop-blur-md hover:bg-black/55'}"
				>
					<ChevronLeft class="h-5 w-5 stroke-[2.4]" />
				</button>

				<!-- Center Username (Appears smoothly on scroll) -->
				<p
					class="pointer-events-none min-w-0 flex-1 truncate text-center text-sm font-extrabold transition-opacity duration-200 {isScrolled
						? 'text-zinc-900 opacity-100 dark:text-white'
						: 'opacity-0'}"
				>
					{profile.username}
				</p>

				<!-- Right: Pencil Button -> /profile/my-profile/profile-settings -->
				<button
					type="button"
					onclick={handleOpenSettings}
					aria-label="Edit profile settings"
					class="pointer-events-auto flex h-10 w-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full transition active:scale-90 {isScrolled
						? 'bg-pink-50 text-zinc-800 hover:bg-pink-100 dark:bg-white/10 dark:text-white'
						: 'bg-black/40 text-white backdrop-blur-md hover:bg-black/55'}"
				>
					<Pencil class="h-[18px] w-[18px]" />
				</button>
			</div>
		</header>

		<div class="mx-auto flex min-h-full w-full max-w-[480px] flex-col">
			<!-- Top Cover Image (Uses User's avatarUrl) -->
			<div class="relative h-[280px] w-full shrink-0 overflow-hidden bg-[#2d0717]">
				{#if profile.avatarUrl}
					<img
						src={profile.avatarUrl}
						alt={profile.username}
						draggable="false"
						class="h-full w-full object-cover object-center"
					/>
				{:else}
					<div
						class="h-full w-full bg-[radial-gradient(circle_at_50%_30%,#ff2e93_0%,#5b1030_55%,#1a040e_100%)]"
					></div>
				{/if}

				<div
					class="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/50 to-transparent"
				></div>
				<div
					class="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/50 to-transparent"
				></div>
			</div>

			<!-- Main Overlapping Profile Card -->
			<div
				class="relative z-10 -mt-7 flex flex-1 flex-col rounded-t-[28px] bg-white pb-[max(2rem,env(safe-area-inset-bottom))] shadow-[0_-10px_30px_rgba(0,0,0,0.18)] dark:bg-[#1a040e]"
			>
				<!-- Top Identity Section -->
				<div class="px-4 pt-4 pb-4">
					<div class="flex items-start gap-3.5">
						<AvatarFrame
							avatarUrl={profile.avatarUrl}
							username={profile.username}
							size="lg"
							frameId={profile.frameId}
						/>

						<div class="min-w-0 flex-1 pt-0.5">
							<h1
								class="truncate text-[19px] leading-snug font-black tracking-tight text-zinc-900 dark:text-white"
							>
								{profile.username || 'VibeLive User'}
							</h1>

							<!-- User ID + Copy -->
							<div class="mt-1 flex items-center gap-1.5">
								<span
									class="font-mono text-xs font-semibold tracking-[0.06em] text-zinc-500 dark:text-pink-200/70"
								>
									ID: {profile.userId}
								</span>
								<button
									type="button"
									onclick={handleCopyId}
									aria-label="Copy User ID"
									class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-pink-50 text-pink-600 transition hover:bg-pink-100 active:scale-90 dark:bg-white/10 dark:text-pink-200/80"
								>
									{#if copiedId}
										<Check class="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
									{:else}
										<Copy class="h-3 w-3" />
									{/if}
								</button>
							</div>

							<!-- Gender (Blue Up Arrow / Pink Down Arrow) + Age & Country ONLY -->
							<div class="mt-2 flex flex-wrap items-center gap-2">
								{#if isMale}
									<span
										class="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm"
									>
										<Mars class="h-3 w-3 stroke-[2.5]" />
										{#if userAge}
											<span>{userAge}</span>
										{/if}
									</span>
								{:else if isFemale}
									<span
										class="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#ff2e93] to-pink-500 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm"
									>
										<Venus class="h-3 w-3 stroke-[2.5]" />
										{#if userAge}
											<span>{userAge}</span>
										{/if}
									</span>
								{/if}

								{#if profile.country}
									<span
										class="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-700 dark:border-pink-300/15 dark:bg-white/10 dark:text-pink-100/90"
									>
										<MapPin class="h-3 w-3 text-[#ff2e93]" />
										<span>{profile.country}</span>
									</span>
								{/if}
							</div>
						</div>
					</div>

					<!-- Social Counts Strip -->
					<div class="mt-4 flex items-center gap-6 px-1">
						<button
							type="button"
							onclick={() => navigateTo('/profile/my-mutual-friends')}
							class="text-left transition active:scale-95"
						>
							<p class="text-base leading-tight font-extrabold text-zinc-900 dark:text-white">
								{formatCount(profile.friendsCount)}
							</p>
							<p class="text-[11px] font-medium text-zinc-500 dark:text-pink-200/60">Friends</p>
						</button>

						<button
							type="button"
							onclick={() => navigateTo('/profile/my-followings')}
							class="text-left transition active:scale-95"
						>
							<p class="text-base leading-tight font-extrabold text-zinc-900 dark:text-white">
								{formatCount(profile.followingCount)}
							</p>
							<p class="text-[11px] font-medium text-zinc-500 dark:text-pink-200/60">Following</p>
						</button>

						<button
							type="button"
							onclick={() => navigateTo('/profile/my-followers')}
							class="text-left transition active:scale-95"
						>
							<p class="text-base leading-tight font-extrabold text-zinc-900 dark:text-white">
								{formatCount(profile.followerCount)}
							</p>
							<p class="text-[11px] font-medium text-zinc-500 dark:text-pink-200/60">Followers</p>
						</button>
					</div>

					<!-- Read-only Bio -->
					<div
						class="mt-3.5 rounded-2xl border border-pink-100 bg-pink-50/45 px-3.5 py-2.5 dark:border-pink-300/10 dark:bg-[#250715]/80"
					>
						<p class="text-xs leading-relaxed text-zinc-600 dark:text-pink-100/80">
							{profile.bio?.trim() || 'No bio added yet.'}
						</p>
					</div>
				</div>

				<!-- Subtle Divider -->
				<div class="h-2 w-full bg-[#f4eff8] dark:bg-[#120209]"></div>

				<!-- Horizontal Tabs Header (Info | Posts) -->
				<div
					role="tablist"
					aria-label="Profile sections"
					class="flex items-center gap-7 border-b border-pink-100 px-5 pt-3 dark:border-pink-300/10"
				>
					{#each tabs as tab, idx (tab.id)}
						{@const isActive = activeTab === idx}
						<button
							type="button"
							role="tab"
							aria-selected={isActive}
							onclick={() => selectTab(idx)}
							class="relative flex flex-col items-center pb-2.5 transition outline-none active:scale-95"
						>
							<span
								class="text-[15px] transition-colors {isActive
									? 'font-extrabold text-zinc-900 dark:text-white'
									: 'font-semibold text-zinc-400 dark:text-pink-200/50'}"
							>
								{tab.label}
							</span>
							<span
								class="absolute bottom-0 h-[3px] rounded-full transition-all duration-300 {isActive
									? 'w-7 bg-gradient-to-r from-[#ff2e93] to-[#ff6bb5] opacity-100'
									: 'w-0 opacity-0'}"
							></span>
						</button>
					{/each}
				</div>

				<!-- Horizontal Swipeable Panels -->
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div
					bind:this={swipeViewportEl}
					ontouchstart={handleTouchStart}
					ontouchmove={handleTouchMove}
					ontouchend={endSwipe}
					ontouchcancel={endSwipe}
					onmousedown={handleMouseDown}
					onmousemove={handleMouseMove}
					onmouseup={handleMouseUp}
					onmouseleave={handleMouseUp}
					class="relative w-full flex-1 overflow-hidden touch-pan-y"
				>
					<div
						style="transform: translate3d(calc(-{activeTab * 100}% + {dragOffset}px), 0, 0);"
						class="flex w-full will-change-transform {isDragging && swipeAxis === 'horizontal'
							? 'transition-none'
							: 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'}"
					>
						<!-- Tab 1: Info -->
						<section role="tabpanel" aria-hidden={activeTab !== 0} class="w-full shrink-0 px-4 py-4">
							<div class="space-y-5">
								<!-- Rich Level & Charm Level Badges Side-by-Side -->
								<div class="grid grid-cols-2 gap-3">
									<RichLevelBadge
										level={profile.richLevel}
										onclick={() => navigateTo('/profile/my-level')}
									/>
									<CharmLevelBadge
										level={profile.charmLevel}
										onclick={() => navigateTo('/profile/my-level')}
									/>
								</div>

								<!-- Contributor Section -> Star Fans -->
								<div class="space-y-2.5">
									<h3 class="text-[15px] font-extrabold tracking-tight text-zinc-900 dark:text-white">
										Contributor
									</h3>

									<button
										type="button"
										onclick={() => navigateTo('/profile/my-profile/my-star-fans')}
										class="inline-flex min-w-[168px] items-center gap-3 rounded-2xl bg-gradient-to-r from-[#ff2e93] via-[#ff4da6] to-[#ff6f91] px-4 py-3 text-left text-white shadow-[0_10px_24px_rgba(255,46,147,0.35)] transition hover:brightness-105 active:scale-95"
									>
										<div
											class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm"
										>
											<Trophy class="h-5 w-5 text-amber-300 drop-shadow-sm" />
										</div>
										<div>
											<p class="text-[10px] font-bold tracking-wider text-pink-100 uppercase">
												Star
											</p>
											<p class="text-base leading-tight font-black tracking-tight text-white">
												FANS
											</p>
										</div>
									</button>
								</div>

								<!-- Gift Received Section -> /profile/my-profile/my-gifts-wall -->
								<div class="border-t border-pink-100 pt-4 dark:border-pink-300/10">
									<GiftReceivedPreview gifts={receivedGifts} />
								</div>
							</div>
						</section>

						<!-- Tab 2: Posts -->
						<section role="tabpanel" aria-hidden={activeTab !== 1} class="w-full shrink-0 px-4 py-6">
							<div
								class="flex flex-col items-center justify-center rounded-3xl border border-dashed border-pink-200 bg-pink-50/40 px-6 py-12 text-center dark:border-pink-300/20 dark:bg-[#230613]/65"
							>
								<div
									class="flex h-14 w-14 items-center justify-center rounded-2xl bg-pink-100 text-[#ff2e93] dark:bg-[#ff2e93]/15 dark:text-[#ff5ca8]"
								>
									<ImageIcon class="h-7 w-7" />
								</div>
								<h3 class="mt-4 text-sm font-extrabold text-zinc-900 dark:text-white">
									No posts yet
								</h3>
								<p class="mt-1 max-w-[240px] text-xs leading-relaxed text-zinc-500 dark:text-pink-200/55">
									Photos and updates you share on Feeds will appear here on your profile.
								</p>
							</div>
						</section>
					</div>
				</div>
			</div>
		</div>
	</div>
{/if}
