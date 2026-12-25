<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { apiFetch } from '#lib/apiConfig';
	import { auth } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import {
		fallbackBadgeStyle,
		type BackendBadgeStyle
	} from '#lib/stores/levelBadges.svelte';
	import AvatarFrame from '#lib/components/profile/AvatarFrame.svelte';
	import RichLevelBadge from '#lib/components/profile/RichLevelBadge.svelte';
	import CharmLevelBadge from '#lib/components/profile/CharmLevelBadge.svelte';
	import GiftReceivedPreview, {
		type ReceivedGiftItem
	} from '#lib/components/profile/GiftReceivedPreview.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import {
		ArrowLeftRight,
		Ban,
		Check,
		ChevronLeft,
		Copy,
		Loader2,
		MapPin,
		Mars,
		MessageCircle,
		RefreshCw,
		ShieldAlert,
		Trophy,
		UserPlus,
		UserX,
		Venus,
		X
	} from '@lucide/svelte';

	interface PublicProfileData {
		uid: string;
		userId: string;
		username: string;
		avatarUrl: string;
		gender: string;
		age: number;
		bio: string;
		country: string;
		richLevel: number;
		charmLevel: number;
		richBadge?: BackendBadgeStyle;
		charmBadge?: BackendBadgeStyle;
		primaryBadge?: BackendBadgeStyle;
		friendsCount: number;
		followingCount: number;
		followerCount: number;
		frameId: string;
		isFollowing: boolean;
		isFriend: boolean;
		receivedGifts: ReceivedGiftItem[];
	}

	let profile = $state<PublicProfileData | null>(null);
	let isLoading = $state(true);
	let errorMsg = $state('');
	let isBlockedOrUnavailable = $state(false);
	let copiedId = $state(false);
	let isScrolled = $state(false);
	let toastMsg = $state('');

	// Action states
	let isUpdatingFollow = $state(false);
	let showMenu = $state(false);
	let showBlockConfirm = $state(false);
	let isBlocking = $state(false);
	let showReportConfirm = $state(false);
	let isReporting = $state(false);

	let targetUserId = $derived((page.params.userId ?? '').trim());
	let isFemale = $derived(profile?.gender?.toLowerCase() === 'female');
	let isMale = $derived(profile?.gender?.toLowerCase() === 'male');

	// Message button style matches user's primary level badge (Charm for Female, Rich for Male)
	let messageBadge = $derived.by<BackendBadgeStyle>(() => {
		if (!profile) return fallbackBadgeStyle('rich', 0);
		if (profile.primaryBadge) return profile.primaryBadge;
		return isFemale
			? fallbackBadgeStyle('charm', profile.charmLevel)
			: fallbackBadgeStyle('rich', profile.richLevel);
	});

	let msgBtnBgCss = $derived(
		messageBadge.isGradient
			? `linear-gradient(135deg, ${messageBadge.bgFrom}, ${messageBadge.bgVia}, ${messageBadge.bgTo})`
			: messageBadge.bgFrom
	);

	let msgBtnBorderCss = $derived.by(() => {
		const cols = messageBadge.borderColors?.length
			? messageBadge.borderColors.join(', ')
			: `${messageBadge.bgFrom}, ${messageBadge.bgTo}, ${messageBadge.bgFrom}`;
		return `conic-gradient(from var(--badge-border-angle), ${cols})`;
	});

	function triggerHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {});
	}

	function showToast(msg: string) {
		toastMsg = msg;
		setTimeout(() => {
			if (toastMsg === msg) toastMsg = '';
		}, 2600);
	}

	function formatCount(val: number): string {
		if (!val) return '0';
		return new Intl.NumberFormat('en-US', {
			notation: 'compact',
			maximumFractionDigits: 1
		}).format(val);
	}

	async function loadPublicProfile(userIdParam: string) {
		isLoading = true;
		errorMsg = '';
		isBlockedOrUnavailable = false;
		profile = null;

		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch(`/users/profile/${encodeURIComponent(userIdParam)}`, {
				headers: {
					Authorization: `Bearer ${idToken}`
				}
			});

			const data = await res.json().catch(() => ({}));
			if (res.status === 403 && data?.code === 'ACCOUNT_SUSPENDED') {
				await logoutUser();
				await goto('/login?suspended=1', { replace: true });
				return;
			}
			if (res.status === 401) {
				await logoutUser();
				await goto('/login', { replace: true });
				return;
			}
			if (res.status === 403 && data?.code === 'PROFILE_BLOCKED') {
				isBlockedOrUnavailable = true;
				errorMsg = data.error || 'This profile is unavailable.';
				isLoading = false;
				return;
			}
			if (res.status === 404) {
				isBlockedOrUnavailable = true;
				errorMsg = 'User not found.';
				isLoading = false;
				return;
			}
			if (!res.ok) {
				throw new Error(data.error || 'Unable to load profile.');
			}

			if (data?.isSelf) {
				await goto('/profile/my-profile', { replace: true });
				return;
			}

			if (data?.profile) {
				profile = data.profile as PublicProfileData;
			} else {
				throw new Error('Profile data unavailable.');
			}
		} catch (err: unknown) {
			errorMsg =
				err instanceof Error ? err.message : 'Unable to connect. Please check your internet.';
		} finally {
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
			if (!targetUserId) {
				await goto('/home', { replace: true });
				return;
			}
			await loadPublicProfile(targetUserId);
		});

		return () => unsubAuth();
	});

	function handleBack() {
		triggerHaptic(ImpactStyle.Light);
		if (typeof window !== 'undefined' && window.history.length > 1) {
			window.history.back();
		} else {
			void goto('/home');
		}
	}

	async function handleCopyId() {
		if (!profile?.userId) return;
		showMenu = false;
		triggerHaptic(ImpactStyle.Light);
		try {
			await navigator.clipboard.writeText(profile.userId);
			copiedId = true;
			showToast(`User ID ${profile.userId} copied`);
			setTimeout(() => {
				copiedId = false;
			}, 1800);
		} catch {
			// Ignore clipboard errors
		}
	}

	async function handleToggleFollow() {
		if (!profile || isUpdatingFollow) return;
		const currentUser = auth.currentUser;
		if (!currentUser) return;

		const nextFollow = !profile.isFollowing;
		isUpdatingFollow = true;
		triggerHaptic(ImpactStyle.Light);

		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch(`/users/${encodeURIComponent(profile.uid)}/follow`, {
				method: nextFollow ? 'POST' : 'DELETE',
				headers: {
					Authorization: `Bearer ${idToken}`
				}
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Unable to update follow status.');
			}

			const nowFollowing = Boolean(data.isFollowing);
			const nowMutual = Boolean(data.isMutual);
			const wasFollowing = profile.isFollowing;
			const wasFriend = profile.isFriend;

			let nextFollowers = profile.followerCount;
			if (!wasFollowing && nowFollowing) nextFollowers += 1;
			if (wasFollowing && !nowFollowing && nextFollowers > 0) nextFollowers -= 1;

			let nextFriends = profile.friendsCount;
			if (!wasFriend && nowMutual) nextFriends += 1;
			if (wasFriend && !nowMutual && nextFriends > 0) nextFriends -= 1;

			profile = {
				...profile,
				isFollowing: nowFollowing,
				isFriend: nowMutual,
				followerCount: nextFollowers,
				friendsCount: nextFriends
			};

			notifyHaptic(NotificationType.Success);
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			showToast(err instanceof Error ? err.message : 'Action failed.');
		} finally {
			isUpdatingFollow = false;
		}
	}

	function handleOpenMessage() {
		if (!profile) return;
		triggerHaptic(ImpactStyle.Medium);
		void goto(`/messages?to=${encodeURIComponent(profile.userId)}`);
	}

	async function handleConfirmBlock() {
		if (!profile || isBlocking) return;
		const currentUser = auth.currentUser;
		if (!currentUser) return;

		isBlocking = true;
		triggerHaptic(ImpactStyle.Medium);

		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch(`/users/${encodeURIComponent(profile.uid)}/block`, {
				method: 'POST',
				headers: {
					Authorization: `Bearer ${idToken}`
				}
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Unable to block user.');
			}

			showBlockConfirm = false;
			notifyHaptic(NotificationType.Success);
			isBlockedOrUnavailable = true;
			errorMsg = `User blocked (${data.blockedCount ?? 1}/10). Manage in Settings > Blocked Users.`;
		} catch (err: unknown) {
			showBlockConfirm = false;
			notifyHaptic(NotificationType.Error);
			showToast(err instanceof Error ? err.message : 'Failed to block user.');
		} finally {
			isBlocking = false;
		}
	}

	async function handleConfirmReportSpam() {
		if (!profile || isReporting) return;
		const currentUser = auth.currentUser;
		if (!currentUser) return;

		isReporting = true;
		triggerHaptic(ImpactStyle.Medium);

		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch(`/users/${encodeURIComponent(profile.uid)}/report`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({ reason: 'spam' })
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Unable to submit report.');
			}

			showReportConfirm = false;
			notifyHaptic(NotificationType.Success);
			showToast(data.message || 'Spam report submitted.');
		} catch (err: unknown) {
			showReportConfirm = false;
			notifyHaptic(NotificationType.Error);
			showToast(err instanceof Error ? err.message : 'Report failed.');
		} finally {
			isReporting = false;
		}
	}

	function handlePageScroll(e: Event) {
		const el = e.currentTarget as HTMLDivElement;
		isScrolled = el.scrollTop > 165;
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
			class="w-full max-w-xs rounded-[28px] border border-pink-200/80 bg-white p-6 shadow-xl dark:border-pink-300/20 dark:bg-[#230613]"
		>
			<div
				class="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-pink-500/12 text-[#ff2e93] dark:text-[#ff5ca8]"
			>
				<UserX class="h-6 w-6" />
			</div>
			<p class="mt-3 text-sm font-extrabold text-zinc-900 dark:text-white">
				{isBlockedOrUnavailable ? 'Profile Unavailable' : 'Unable to Load'}
			</p>
			<p class="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-pink-200/65">{errorMsg}</p>

			<div class="mt-5 flex items-center justify-center gap-2.5">
				<button
					type="button"
					onclick={handleBack}
					class="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-zinc-200 bg-zinc-100 px-4 text-xs font-bold text-zinc-700 active:scale-95 dark:border-white/15 dark:bg-white/10 dark:text-pink-100"
				>
					Go Back
				</button>

				{#if !isBlockedOrUnavailable}
					<button
						type="button"
						onclick={() => loadPublicProfile(targetUserId)}
						class="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-4 text-xs font-bold text-white shadow-md active:scale-95"
					>
						<RefreshCw class="h-3.5 w-3.5" />
						<span>Retry</span>
					</button>
				{/if}
			</div>
		</div>
	</div>
{:else if profile}
	<div
		onscroll={handlePageScroll}
		class="relative h-dvh w-full overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[#130209] dark:text-white"
	>
		<!-- Floating Feedback Toast -->
		{#if toastMsg}
			<div
				class="fixed top-[max(4.25rem,calc(env(safe-area-inset-top)+3.4rem))] left-1/2 z-50 -translate-x-1/2"
			>
				<div
					class="rounded-full border border-pink-200 bg-zinc-900/95 px-4 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-xl backdrop-blur-xl dark:border-pink-400/30 dark:bg-[#360b1e]/95"
				>
					{toastMsg}
				</div>
			</div>
		{/if}

		<!-- Floating / Sticky Top Action Bar -->
		<header
			class="pointer-events-none fixed inset-x-0 top-0 z-40 transition-all duration-200 {isScrolled
				? 'border-b border-pink-200/70 bg-white/95 shadow-sm backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#220512]/95'
				: 'bg-transparent'}"
		>
			<div
				class="mx-auto flex w-full max-w-[480px] items-center justify-between gap-3 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-2.5"
			>
				<!-- Left: Back Button -->
				<button
					type="button"
					onclick={handleBack}
					aria-label="Go back"
					class="pointer-events-auto flex h-10 w-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full transition active:scale-90 {isScrolled
						? 'bg-pink-50 text-zinc-800 hover:bg-pink-100 dark:bg-white/10 dark:text-white'
						: 'bg-black/40 text-white backdrop-blur-md hover:bg-black/55'}"
				>
					<ChevronLeft class="h-5 w-5 stroke-[2.4]" />
				</button>

				<!-- Center Username (Fades in on scroll) -->
				<p
					class="pointer-events-none min-w-0 flex-1 truncate text-center text-sm font-extrabold transition-opacity duration-200 {isScrolled
						? 'text-zinc-900 opacity-100 dark:text-white'
						: 'opacity-0'}"
				>
					{profile.username}
				</p>

				<!-- Right: 3-Dot Menu Button -->
				<div class="pointer-events-auto relative">
					<button
						type="button"
						onclick={() => {
							triggerHaptic(ImpactStyle.Light);
							showMenu = !showMenu;
						}}
						aria-label="More options"
						aria-expanded={showMenu}
						class="flex h-10 w-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full transition active:scale-90 {isScrolled
							? 'bg-pink-50 text-zinc-800 hover:bg-pink-100 dark:bg-white/10 dark:text-white'
							: 'bg-black/40 text-white backdrop-blur-md hover:bg-black/55'}"
					>
						<svg class="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<circle cx="12" cy="5" r="2" />
							<circle cx="12" cy="12" r="2" />
							<circle cx="12" cy="19" r="2" />
						</svg>
					</button>

					<!-- 3-Dot Dropdown Menu: Copy UserID, Report Spam, Block -->
					{#if showMenu}
						<button
							type="button"
							aria-label="Close menu"
							onclick={() => (showMenu = false)}
							class="fixed inset-0 z-40 cursor-default bg-transparent"
						></button>

						<div
							class="absolute top-12 right-0 z-50 w-48 divide-y divide-pink-100 overflow-hidden rounded-2xl border border-pink-200/85 bg-white shadow-2xl dark:divide-white/10 dark:border-pink-300/25 dark:bg-[#230613]"
						>
							<button
								type="button"
								onclick={handleCopyId}
								class="flex w-full cursor-pointer items-center gap-2.5 px-4 py-3 text-left text-xs font-bold text-zinc-800 transition hover:bg-pink-50 dark:text-white dark:hover:bg-white/8"
							>
								<Copy class="h-4 w-4 text-sky-500" />
								<span>Copy User ID</span>
							</button>

							<button
								type="button"
								onclick={() => {
									showMenu = false;
									triggerHaptic(ImpactStyle.Light);
									showReportConfirm = true;
								}}
								class="flex w-full cursor-pointer items-center gap-2.5 px-4 py-3 text-left text-xs font-bold text-amber-600 transition hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-white/8"
							>
								<ShieldAlert class="h-4 w-4" />
								<span>Report Spam</span>
							</button>

							<button
								type="button"
								onclick={() => {
									showMenu = false;
									triggerHaptic(ImpactStyle.Light);
									showBlockConfirm = true;
								}}
								class="flex w-full cursor-pointer items-center gap-2.5 px-4 py-3 text-left text-xs font-bold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
							>
								<Ban class="h-4 w-4" />
								<span>Block User</span>
							</button>
						</div>
					{/if}
				</div>
			</div>
		</header>

		<div class="mx-auto flex min-h-full w-full max-w-[480px] flex-col">
			<!-- Top Cover Image -->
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
				class="relative z-10 -mt-7 flex flex-1 flex-col rounded-t-[28px] bg-white pb-[calc(6.25rem+env(safe-area-inset-bottom))] shadow-[0_-10px_30px_rgba(0,0,0,0.18)] dark:bg-[#1a040e]"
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
									class="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-pink-50 text-pink-600 transition hover:bg-pink-100 active:scale-90 dark:bg-white/10 dark:text-pink-200/80"
								>
									{#if copiedId}
										<Check class="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
									{:else}
										<Copy class="h-3 w-3" />
									{/if}
								</button>
							</div>

							<!-- Gender + Age & Country ONLY -->
							<div class="mt-2 flex flex-wrap items-center gap-2">
								{#if isMale}
									<span
										class="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm"
									>
										<Mars class="h-3 w-3 stroke-[2.5]" />
										{#if profile.age > 0}
											<span>{profile.age}</span>
										{/if}
									</span>
								{:else if isFemale}
									<span
										class="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#ff2e93] to-pink-500 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm"
									>
										<Venus class="h-3 w-3 stroke-[2.5]" />
										{#if profile.age > 0}
											<span>{profile.age}</span>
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

					<!-- Read-Only Social Counts Strip (Count only, non-clickable) -->
					<div class="mt-4 flex items-center gap-6 px-1">
						<div>
							<p class="text-base leading-tight font-extrabold text-zinc-900 dark:text-white">
								{formatCount(profile.friendsCount)}
							</p>
							<p class="text-[11px] font-medium text-zinc-500 dark:text-pink-200/60">Friends</p>
						</div>

						<div>
							<p class="text-base leading-tight font-extrabold text-zinc-900 dark:text-white">
								{formatCount(profile.followingCount)}
							</p>
							<p class="text-[11px] font-medium text-zinc-500 dark:text-pink-200/60">Following</p>
						</div>

						<div>
							<p class="text-base leading-tight font-extrabold text-zinc-900 dark:text-white">
								{formatCount(profile.followerCount)}
							</p>
							<p class="text-[11px] font-medium text-zinc-500 dark:text-pink-200/60">Followers</p>
						</div>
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

				<!-- Profile Details Section -->
				<section class="w-full px-4 py-4">
					<div class="space-y-5">
						<!-- Rich Level & Charm Level Badges Side-by-Side -->
						<div class="grid grid-cols-2 gap-3">
							<RichLevelBadge
								level={profile.richLevel}
								badgeStyle={profile.richBadge ?? null}
							/>
							<CharmLevelBadge
								level={profile.charmLevel}
								badgeStyle={profile.charmBadge ?? null}
							/>
						</div>

						<!-- Contributor Section -> Star Fans -->
						<div class="space-y-2.5">
							<h3 class="text-[15px] font-extrabold tracking-tight text-zinc-900 dark:text-white">
								Contributor
							</h3>

							<button
								type="button"
								onclick={() => {
									if (!profile) return;
									triggerHaptic(ImpactStyle.Light);
									void goto(`/u/${encodeURIComponent(profile.userId)}/star-fans`);
								}}
								class="inline-flex min-w-[168px] cursor-pointer items-center gap-3 rounded-2xl bg-gradient-to-r from-[#ff2e93] via-[#ff4da6] to-[#ff6f91] px-4 py-3 text-left text-white shadow-[0_10px_24px_rgba(255,46,147,0.32)] transition hover:brightness-105 active:scale-95"
							>
								<div
									class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm"
								>
									<Trophy class="h-5 w-5 text-amber-300 drop-shadow-sm" />
								</div>
								<div>
									<p class="text-[10px] font-bold tracking-wider text-pink-100 uppercase">Star</p>
									<p class="text-base leading-tight font-black tracking-tight text-white">FANS</p>
								</div>
							</button>
						</div>

						<!-- Gift Received Section -> /u/[userId]/gifts-wall -->
						<div class="border-t border-pink-100 pt-4 dark:border-pink-300/10">
							<GiftReceivedPreview
								gifts={profile.receivedGifts}
								href={`/u/${encodeURIComponent(profile.userId)}/gifts-wall`}
							/>
						</div>
					</div>
				</section>
			</div>
		</div>

		<!-- Sticky Bottom Action Bar: Follow/Unfollow + Level-Badge Colored Message Button -->
		<div
			class="fixed inset-x-0 bottom-0 z-30 border-t border-pink-200/75 bg-white/95 px-4 pt-2.5 pb-[max(0.85rem,env(safe-area-inset-bottom))] backdrop-blur-2xl dark:border-pink-300/15 dark:bg-[#1a040e]/95"
		>
			<div class="mx-auto grid w-full max-w-[480px] grid-cols-2 gap-3">
				<!-- Follow / Following / Friends Button -->
				<button
					type="button"
					disabled={isUpdatingFollow}
					onclick={handleToggleFollow}
					class="inline-flex h-12 cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-2xl text-xs font-extrabold tracking-wide transition active:scale-[0.97] disabled:opacity-60 {profile.isFollowing
						? 'border border-pink-200 bg-pink-50 text-zinc-800 hover:bg-pink-100 dark:border-pink-300/25 dark:bg-[#2d0818] dark:text-pink-100'
						: 'border border-pink-200/90 bg-white text-[#ff2e93] shadow-sm hover:bg-pink-50 dark:border-pink-400/35 dark:bg-white/10 dark:text-[#ff6bb5]'}"
				>
					{#if isUpdatingFollow}
						<Loader2 class="h-4 w-4 animate-spin" />
					{:else if profile.isFriend}
						<ArrowLeftRight class="h-4 w-4 text-[#ff2e93] dark:text-[#ff6bb5]" />
						<span>Friends</span>
					{:else if profile.isFollowing}
						<Check class="h-4 w-4 text-emerald-500 dark:text-emerald-400" />
						<span>Following</span>
					{:else}
						<UserPlus class="h-4 w-4" />
						<span>Follow</span>
					{/if}
				</button>

				<!-- Private Message Button (Styled with User's Gender Level Badge Color) -->
				{#if messageBadge.hasGradientBorder}
					<div
						style="background: {msgBtnBorderCss}; box-shadow: 0 8px 22px {messageBadge.glowColor};"
						class="animate-badge-border rounded-2xl p-[2px]"
					>
						<button
							type="button"
							onclick={handleOpenMessage}
							style="background: {msgBtnBgCss}; color: {messageBadge.textColor};"
							class="relative flex h-[44px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2 overflow-hidden rounded-[14px] text-xs font-extrabold tracking-wide transition active:scale-[0.97]"
						>
							<span
								class="animate-badge-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent"
							></span>
							<MessageCircle class="relative z-10 h-4 w-4" />
							<span class="relative z-10">Message</span>
						</button>
					</div>
				{:else}
					<button
						type="button"
						onclick={handleOpenMessage}
						style="background: {msgBtnBgCss}; color: {messageBadge.textColor}; border-color: {messageBadge.borderColor}; box-shadow: 0 8px 22px {messageBadge.glowColor};"
						class="relative flex h-12 w-full cursor-pointer touch-manipulation items-center justify-center gap-2 overflow-hidden rounded-2xl border text-xs font-extrabold tracking-wide transition active:scale-[0.97]"
					>
						{#if messageBadge.isAnimated}
							<span
								class="animate-badge-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent"
							></span>
						{/if}
						<MessageCircle class="relative z-10 h-4 w-4" />
						<span class="relative z-10">Message</span>
					</button>
				{/if}
			</div>
		</div>
	</div>

	<!-- Block Confirmation Dialog -->
	{#if showBlockConfirm}
		<div
			role="dialog"
			aria-modal="true"
			class="fixed inset-0 z-[100] flex items-center justify-center p-5 select-none"
		>
			<button
				type="button"
				aria-label="Close dialog"
				disabled={isBlocking}
				onclick={() => (showBlockConfirm = false)}
				class="absolute inset-0 bg-black/70 backdrop-blur-md"
			></button>

			<div
				class="relative z-10 w-full max-w-[340px] rounded-[28px] border border-pink-200/80 bg-white p-6 text-center text-zinc-900 shadow-2xl dark:border-pink-400/25 dark:bg-[#230613] dark:text-white"
			>
				<button
					type="button"
					disabled={isBlocking}
					onclick={() => (showBlockConfirm = false)}
					aria-label="Close"
					class="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-white/10 dark:text-pink-200"
				>
					<X class="h-4 w-4" />
				</button>

				<div
					class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500"
				>
					<Ban class="h-6 w-6" />
				</div>

				<h3 class="mt-4 text-base font-extrabold">Block {profile.username}?</h3>
				<p class="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-pink-200/65">
					They will no longer be able to view your profile or follow you. You can block up to
					<strong>10 users</strong> total.
				</p>

				<div class="mt-5 grid grid-cols-2 gap-3">
					<button
						type="button"
						disabled={isBlocking}
						onclick={() => (showBlockConfirm = false)}
						class="h-11 rounded-2xl border border-zinc-200 bg-zinc-100 text-xs font-bold text-zinc-700 dark:border-pink-300/20 dark:bg-[#360b1e] dark:text-pink-100"
					>
						Cancel
					</button>
					<button
						type="button"
						disabled={isBlocking}
						onclick={handleConfirmBlock}
						class="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-rose-500 to-[#d81b6f] text-xs font-bold text-white shadow-lg disabled:opacity-60"
					>
						{#if isBlocking}
							<Loader2 class="h-4 w-4 animate-spin" />
							<span>Blocking...</span>
						{:else}
							<span>Block</span>
						{/if}
					</button>
				</div>
			</div>
		</div>
	{/if}

	<!-- Report Spam Confirmation Dialog -->
	{#if showReportConfirm}
		<div
			role="dialog"
			aria-modal="true"
			class="fixed inset-0 z-[100] flex items-center justify-center p-5 select-none"
		>
			<button
				type="button"
				aria-label="Close dialog"
				disabled={isReporting}
				onclick={() => (showReportConfirm = false)}
				class="absolute inset-0 bg-black/70 backdrop-blur-md"
			></button>

			<div
				class="relative z-10 w-full max-w-[340px] rounded-[28px] border border-pink-200/80 bg-white p-6 text-center text-zinc-900 shadow-2xl dark:border-pink-400/25 dark:bg-[#230613] dark:text-white"
			>
				<button
					type="button"
					disabled={isReporting}
					onclick={() => (showReportConfirm = false)}
					aria-label="Close"
					class="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-white/10 dark:text-pink-200"
				>
					<X class="h-4 w-4" />
				</button>

				<div
					class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500"
				>
					<ShieldAlert class="h-6 w-6" />
				</div>

				<h3 class="mt-4 text-base font-extrabold">Report Spam?</h3>
				<p class="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-pink-200/65">
					Report <strong>{profile.username}</strong> (ID: {profile.userId}) for spam or abusive
					activity?
				</p>

				<div class="mt-5 grid grid-cols-2 gap-3">
					<button
						type="button"
						disabled={isReporting}
						onclick={() => (showReportConfirm = false)}
						class="h-11 rounded-2xl border border-zinc-200 bg-zinc-100 text-xs font-bold text-zinc-700 dark:border-pink-300/20 dark:bg-[#360b1e] dark:text-pink-100"
					>
						Cancel
					</button>
					<button
						type="button"
						disabled={isReporting}
						onclick={handleConfirmReportSpam}
						class="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 text-xs font-bold text-white shadow-lg disabled:opacity-60"
					>
						{#if isReporting}
							<Loader2 class="h-4 w-4 animate-spin" />
							<span>Reporting...</span>
						{:else}
							<span>Report Spam</span>
						{/if}
					</button>
				</div>
			</div>
		</div>
	{/if}
{/if}
