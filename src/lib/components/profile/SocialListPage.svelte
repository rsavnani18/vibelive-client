<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import type { BackendBadgeStyle } from '#lib/stores/levelBadges.svelte';
	import AvatarFrame from '#lib/components/profile/AvatarFrame.svelte';
	import LevelPill from '#lib/components/profile/LevelPill.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import {
		ArrowLeftRight,
		Check,
		ChevronLeft,
		Loader2,
		Mars,
		RefreshCw,
		UserPlus,
		Users,
		Venus
	} from '@lucide/svelte';

	export interface SocialUserCard {
		uid: string;
		userId: string;
		username: string;
		avatarUrl: string;
		gender: string;
		age: number;
		levelType: 'charm' | 'rich';
		level: number;
		badgeStyle?: BackendBadgeStyle | null;
		isFollowing: boolean;
		isFriend: boolean;
	}

	let {
		mode = 'friends'
	}: {
		mode: 'friends' | 'following' | 'followers';
	} = $props();

	const CHUNK_SIZE = 20;

	const navTabs = [
		{ id: 'friends', label: 'Friends', href: '/profile/my-mutual-friends' },
		{ id: 'following', label: 'Following', href: '/profile/my-followings' },
		{ id: 'followers', label: 'Followers', href: '/profile/my-followers' }
	] as const;

	let isInitialLoading = $state(true);
	let isLoadingMore = $state(false);
	let items = $state<SocialUserCard[]>([]);
	let nextCursor = $state('');
	let hasMore = $state(false);
	let totalCount = $state(0);
	let errorMsg = $state('');
	let busyUidMap = $state<Record<string, boolean>>({});

	let sentinelEl = $state<HTMLDivElement | null>(null);

	let pageTitle = $derived(
		mode === 'friends' ? 'Friends' : mode === 'following' ? 'Following' : 'Followers'
	);

	let emptyTitle = $derived(
		mode === 'friends'
			? 'No mutual friends yet'
			: mode === 'following'
				? 'Not following anyone yet'
				: 'No followers yet'
	);

	let emptySubtitle = $derived(
		mode === 'friends'
			? 'When you and another user follow each other, you become mutual friends here.'
			: mode === 'following'
				? 'Search users by their 9-digit ID and tap Follow to build your network.'
				: 'Users who follow you will appear here.'
	);

	function triggerHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {});
	}

	async function fetchChunk(reset = false) {
		if (reset) {
			isInitialLoading = true;
			errorMsg = '';
		} else {
			if (isLoadingMore || !hasMore || !nextCursor) return;
			isLoadingMore = true;
		}

		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		try {
			const idToken = await currentUser.getIdToken();
			const params = new URLSearchParams({ limit: String(CHUNK_SIZE) });
			if (!reset && nextCursor) {
				params.set('cursor', nextCursor);
			}

			const res = await fetch(`${PUBLIC_API_BASE_URL}/users/${mode}?${params.toString()}`, {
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
			if (res.status === 401 || res.status === 403) {
				await logoutUser();
				await goto('/login', { replace: true });
				return;
			}
			if (!res.ok) {
				throw new Error(data.error || `Unable to load ${pageTitle.toLowerCase()}.`);
			}

			const incoming: SocialUserCard[] = Array.isArray(data.items) ? data.items : [];
			if (reset) {
				items = incoming;
			} else {
				const existingIds = new Set(items.map((i) => i.uid));
				const uniqueNew = incoming.filter((i) => !existingIds.has(i.uid));
				items = [...items, ...uniqueNew];
			}

			nextCursor = typeof data.nextCursor === 'string' ? data.nextCursor : '';
			hasMore = Boolean(data.hasMore && nextCursor);
			if (typeof data.total === 'number') {
				totalCount = data.total;
			}
		} catch (err: unknown) {
			errorMsg = err instanceof Error ? err.message : 'Connection failed. Please try again.';
		} finally {
			isInitialLoading = false;
			isLoadingMore = false;
		}
	}

	onMount(() => {
		const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
			unsubAuth();
			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}
			await fetchChunk(true);
		});

		return () => unsubAuth();
	});

	// Automatic Infinite Scroll Observer when bottom sentinel enters viewport
	$effect(() => {
		const el = sentinelEl;
		if (!el || !hasMore || isInitialLoading) return;

		const observer = new IntersectionObserver(
			(entries) => {
				if (entries[0]?.isIntersecting && hasMore && !isLoadingMore) {
					void fetchChunk(false);
				}
			},
			{ rootMargin: '180px' }
		);

		observer.observe(el);
		return () => observer.disconnect();
	});

	function handleBack() {
		triggerHaptic(ImpactStyle.Light);
		void goto('/profile');
	}

	function handleSwitchTab(href: string, targetMode: 'friends' | 'following' | 'followers') {
		if (targetMode === mode) return;
		triggerHaptic(ImpactStyle.Light);
		void goto(href, { replace: true });
	}

	function handleOpenProfile(user: SocialUserCard) {
		triggerHaptic(ImpactStyle.Light);
		void goto(`/u/${encodeURIComponent(user.userId)}`);
	}

	async function handleToggleFollow(e: MouseEvent, target: SocialUserCard) {
		e.stopPropagation();
		if (busyUidMap[target.uid]) return;

		const currentUser = auth.currentUser;
		if (!currentUser) return;

		const nextFollow = !target.isFollowing;
		busyUidMap = { ...busyUidMap, [target.uid]: true };
		triggerHaptic(ImpactStyle.Light);

		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(
				`${PUBLIC_API_BASE_URL}/users/${encodeURIComponent(target.uid)}/follow`,
				{
					method: nextFollow ? 'POST' : 'DELETE',
					headers: {
						Authorization: `Bearer ${idToken}`
					}
				}
			);

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Action failed.');
			}

			const nowFollowing = Boolean(data.isFollowing);
			const nowMutual = Boolean(data.isMutual);

			if (!nowFollowing && (mode === 'friends' || mode === 'following')) {
				items = items.filter((item) => item.uid !== target.uid);
				totalCount = Math.max(0, totalCount - 1);
			} else {
				items = items.map((item) =>
					item.uid === target.uid
						? { ...item, isFollowing: nowFollowing, isFriend: nowMutual }
						: item
				);
			}

			notifyHaptic(NotificationType.Success);
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			errorMsg = err instanceof Error ? err.message : 'Unable to update follow status.';
		} finally {
			const updated = { ...busyUidMap };
			delete updated[target.uid];
			busyUidMap = updated;
		}
	}
</script>

<div
	class="relative h-dvh w-full overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
>
	<!-- Sticky Top Header + Sub-Tab Bar -->
	<header
		class="sticky top-0 z-30 border-b border-pink-200/70 bg-white/95 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#220512]/92"
	>
		<div class="mx-auto w-full max-w-[460px]">
			<div class="flex items-center justify-between">
				<button
					type="button"
					onclick={handleBack}
					aria-label="Back to My Account"
					class="flex h-10 w-10 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-pink-50 text-zinc-800 transition hover:bg-pink-100 active:scale-90 dark:bg-white/10 dark:text-white"
				>
					<ChevronLeft class="h-5 w-5 stroke-[2.4]" />
				</button>

				<div class="flex items-center gap-1.5">
					<h1 class="text-base font-extrabold tracking-tight text-zinc-900 dark:text-white">
						{pageTitle}
					</h1>
					{#if !isInitialLoading}
						<span
							class="rounded-full bg-pink-500/12 px-2 py-0.5 font-mono text-[11px] font-bold text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]"
						>
							{totalCount}
						</span>
					{/if}
				</div>

				<div class="h-10 w-10"></div>
			</div>

			<!-- Quick Switch Tabs -->
			<div
				class="mt-3 grid grid-cols-3 rounded-full border border-pink-200/75 bg-pink-50/70 p-1 dark:border-white/10 dark:bg-white/6"
			>
				{#each navTabs as tab (tab.id)}
					{@const active = tab.id === mode}
					<button
						type="button"
						onclick={() => handleSwitchTab(tab.href, tab.id)}
						class="cursor-pointer touch-manipulation rounded-full py-1.5 text-xs font-extrabold transition-all {active
							? 'bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] text-white shadow-sm'
							: 'text-zinc-500 hover:text-zinc-800 dark:text-pink-200/65 dark:hover:text-white'}"
					>
						{tab.label}
					</button>
				{/each}
			</div>
		</div>
	</header>

	<!-- Scrollable Content -->
	<main
		class="mx-auto flex w-full max-w-[460px] flex-col gap-3 px-4 pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]"
	>
		{#if errorMsg && items.length > 0}
			<div
				class="rounded-2xl border border-rose-300/70 bg-rose-50 px-3.5 py-2 text-center text-xs font-semibold text-rose-600 dark:border-rose-400/30 dark:bg-rose-950/70 dark:text-rose-200"
			>
				{errorMsg}
			</div>
		{/if}

		{#if isInitialLoading}
			<div class="flex flex-col items-center justify-center py-20">
				<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
			</div>
		{:else if errorMsg && items.length === 0}
			<div
				class="rounded-[26px] border border-rose-300/60 bg-white/95 p-6 text-center shadow-lg dark:border-rose-400/30 dark:bg-[#230613]"
			>
				<p class="text-xs font-medium text-rose-600 dark:text-rose-200">{errorMsg}</p>
				<button
					type="button"
					onclick={() => fetchChunk(true)}
					class="mt-4 inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-5 text-xs font-bold text-white uppercase shadow-md active:scale-95"
				>
					<RefreshCw class="h-3.5 w-3.5" />
					Retry
				</button>
			</div>
		{:else if items.length === 0}
			<div
				class="flex flex-col items-center rounded-[26px] border border-pink-200/70 bg-white/95 px-6 py-12 text-center shadow-[0_12px_32px_rgba(255,46,147,0.06)] dark:border-pink-300/15 dark:bg-[#230613]/85"
			>
				<div
					class="flex h-14 w-14 items-center justify-center rounded-2xl bg-pink-500/12 text-[#ff2e93] dark:text-[#ff5ca8]"
				>
					<Users class="h-7 w-7" />
				</div>
				<h2 class="mt-3.5 text-sm font-extrabold text-zinc-900 dark:text-white">{emptyTitle}</h2>
				<p class="mt-1 max-w-[250px] text-xs leading-relaxed text-zinc-500 dark:text-pink-200/55">
					{emptySubtitle}
				</p>
			</div>
		{:else}
			{#each items as user (user.uid)}
				{@const isFemale = user.gender?.toLowerCase() === 'female'}
				{@const isMale = user.gender?.toLowerCase() === 'male'}
				{@const isBusy = Boolean(busyUidMap[user.uid])}

				<div
					role="button"
					tabindex="0"
					onclick={() => handleOpenProfile(user)}
					onkeydown={(e) => {
						if (e.key === 'Enter' || e.key === ' ') {
							e.preventDefault();
							handleOpenProfile(user);
						}
					}}
					class="group flex w-full cursor-pointer touch-manipulation items-center justify-between gap-3 rounded-[24px] border border-pink-200/75 bg-white/95 p-3.5 text-left shadow-[0_10px_28px_rgba(255,46,147,0.07)] backdrop-blur-xl transition hover:border-[#ff2e93]/45 active:scale-[0.99] dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_16px_40px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.08)]"
				>
					<div class="flex min-w-0 flex-1 items-center gap-3">
						<div class="shrink-0">
							<AvatarFrame avatarUrl={user.avatarUrl} username={user.username} size="sm" />
						</div>

						<div class="min-w-0 flex-1">
							<div class="flex items-center gap-1.5">
								<p
									class="truncate text-[14px] font-extrabold text-zinc-900 transition-colors group-hover:text-[#ff2e93] dark:text-white dark:group-hover:text-[#ff6bb5]"
								>
									{user.username}
								</p>

								<LevelPill
									kind={isFemale ? 'charm' : 'rich'}
									level={user.level}
									badgeStyle={user.badgeStyle ?? null}
								/>
							</div>

							<div class="mt-1.5 flex flex-wrap items-center gap-1.5">
								<span
									class="font-mono text-[11px] font-semibold tracking-wider text-zinc-500 dark:text-pink-200/70"
								>
									ID: {user.userId}
								</span>

								{#if isFemale}
									<span
										class="inline-flex items-center gap-0.5 rounded-full bg-pink-500/12 px-2 py-0.5 text-[10px] font-bold text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]"
									>
										<Venus class="h-2.5 w-2.5 stroke-[2.5]" />
										{#if user.age > 0}
											<span>{user.age}</span>
										{/if}
									</span>
								{:else if isMale}
									<span
										class="inline-flex items-center gap-0.5 rounded-full bg-sky-500/12 px-2 py-0.5 text-[10px] font-bold text-sky-600 dark:bg-sky-500/20 dark:text-sky-300"
									>
										<Mars class="h-2.5 w-2.5 stroke-[2.5]" />
										{#if user.age > 0}
											<span>{user.age}</span>
										{/if}
									</span>
								{/if}
							</div>
						</div>
					</div>

					<!-- Right Follow / Following / Friends Button -->
					<button
						type="button"
						disabled={isBusy}
						onclick={(e) => handleToggleFollow(e, user)}
						class="inline-flex h-9 shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-all active:scale-95 disabled:opacity-60 {user.isFollowing
							? 'border border-pink-200 bg-pink-50/90 text-zinc-700 hover:bg-pink-100 dark:border-pink-300/25 dark:bg-[#360b1e]/90 dark:text-pink-100 dark:hover:bg-[#440e26]'
							: 'bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#d81b6f] text-white shadow-[0_6px_18px_rgba(255,46,147,0.38)] hover:brightness-110'}"
					>
						{#if isBusy}
							<Loader2 class="h-3.5 w-3.5 animate-spin" />
						{:else if user.isFriend}
							<ArrowLeftRight class="h-3.5 w-3.5 text-[#ff2e93] dark:text-[#ff6bb5]" />
							<span>Friends</span>
						{:else if user.isFollowing}
							<Check class="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
							<span>Following</span>
						{:else}
							<UserPlus class="h-3.5 w-3.5" />
							<span>Follow</span>
						{/if}
					</button>
				</div>
			{/each}

			<!-- Infinite Scroll Sentinel -->
			<div bind:this={sentinelEl} class="flex flex-col items-center justify-center py-4">
				{#if isLoadingMore}
					<Loader2 class="h-5 w-5 animate-spin text-[#ff2e93]" />
				{:else if !hasMore && items.length > 0}
					<p class="text-[11px] font-medium text-zinc-400 dark:text-pink-200/40">
						All {items.length} loaded
					</p>
				{/if}
			</div>
		{/if}
	</main>
</div>
