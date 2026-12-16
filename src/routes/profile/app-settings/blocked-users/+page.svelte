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
		Ban,
		ChevronLeft,
		Loader2,
		Mars,
		RefreshCw,
		ShieldCheck,
		Venus
	} from '@lucide/svelte';

	interface BlockedUserItem {
		uid: string;
		userId: string;
		username: string;
		avatarUrl: string;
		gender: string;
		age: number;
		levelType: 'charm' | 'rich';
		level: number;
		badgeStyle?: BackendBadgeStyle | null;
	}

	let isLoading = $state(true);
	let items = $state<BlockedUserItem[]>([]);
	let blockedCount = $state(0);
	let maxBlocked = $state(10);
	let errorMsg = $state('');
	let unblockingUidMap = $state<Record<string, boolean>>({});

	function triggerHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {});
	}

	async function loadBlockedUsers() {
		isLoading = true;
		errorMsg = '';

		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(`${PUBLIC_API_BASE_URL}/users/blocked`, {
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
				throw new Error(data.error || 'Unable to load blocked users.');
			}

			items = Array.isArray(data.items) ? data.items : [];
			blockedCount = typeof data.blockedCount === 'number' ? data.blockedCount : items.length;
			maxBlocked = typeof data.maxBlocked === 'number' ? data.maxBlocked : 10;
		} catch (err: unknown) {
			errorMsg = err instanceof Error ? err.message : 'Connection failed. Please try again.';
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
			await loadBlockedUsers();
		});

		return () => unsubAuth();
	});

	function handleBack() {
		triggerHaptic(ImpactStyle.Light);
		void goto('/profile/app-settings');
	}

	async function handleUnblock(target: BlockedUserItem) {
		if (unblockingUidMap[target.uid]) return;
		const currentUser = auth.currentUser;
		if (!currentUser) return;

		unblockingUidMap = { ...unblockingUidMap, [target.uid]: true };
		triggerHaptic(ImpactStyle.Medium);

		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(
				`${PUBLIC_API_BASE_URL}/users/${encodeURIComponent(target.uid)}/block`,
				{
					method: 'DELETE',
					headers: {
						Authorization: `Bearer ${idToken}`
					}
				}
			);

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Failed to unblock user.');
			}

			items = items.filter((u) => u.uid !== target.uid);
			blockedCount =
				typeof data.blockedCount === 'number'
					? data.blockedCount
					: Math.max(0, blockedCount - 1);

			notifyHaptic(NotificationType.Success);
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			errorMsg = err instanceof Error ? err.message : 'Unable to unblock user.';
		} finally {
			const nextMap = { ...unblockingUidMap };
			delete nextMap[target.uid];
			unblockingUidMap = nextMap;
		}
	}
</script>

<div
	class="relative h-dvh w-full overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
>
	<!-- Sticky Top Bar with (X/10) Counter -->
	<header
		class="sticky top-0 z-30 border-b border-pink-200/70 bg-white/95 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#220512]/92"
	>
		<div class="mx-auto flex w-full max-w-[460px] items-center justify-between">
			<button
				type="button"
				onclick={handleBack}
				aria-label="Back to Settings"
				class="flex h-10 w-10 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-pink-50 text-zinc-800 transition hover:bg-pink-100 active:scale-90 dark:bg-white/10 dark:text-white"
			>
				<ChevronLeft class="h-5 w-5 stroke-[2.4]" />
			</button>

			<div class="flex items-center gap-2">
				<h1 class="text-base font-extrabold tracking-tight text-zinc-900 dark:text-white">
					Blocked Users
				</h1>
				<span
					class="rounded-full px-2.5 py-0.5 font-mono text-xs font-extrabold {blockedCount >=
					maxBlocked
						? 'bg-rose-500/15 text-rose-600 dark:bg-rose-500/25 dark:text-rose-300'
						: 'bg-pink-500/12 text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]'}"
				>
					({blockedCount}/{maxBlocked})
				</span>
			</div>

			<div class="h-10 w-10"></div>
		</div>
	</header>

	<!-- Main List -->
	<main
		class="mx-auto flex w-full max-w-[460px] flex-col gap-3 px-4 pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]"
	>
		<!-- Capacity Info Banner -->
		<div
			class="flex items-center justify-between rounded-2xl border border-pink-200/70 bg-white/95 px-4 py-2.5 text-xs shadow-2xs dark:border-pink-300/15 dark:bg-[#230613]/85"
		>
			<span class="font-medium text-zinc-600 dark:text-pink-200/75">
				Blocked slots used ({blockedCount}/{maxBlocked})
			</span>
			<span class="font-mono text-[11px] font-bold text-zinc-400 dark:text-pink-200/50">
				Max {maxBlocked}
			</span>
		</div>

		{#if errorMsg && items.length > 0}
			<div
				class="rounded-2xl border border-rose-300/70 bg-rose-50 px-3.5 py-2 text-center text-xs font-semibold text-rose-600 dark:border-rose-400/30 dark:bg-rose-950/70 dark:text-rose-200"
			>
				{errorMsg}
			</div>
		{/if}

		{#if isLoading}
			<div class="flex items-center justify-center py-20">
				<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
			</div>
		{:else if errorMsg && items.length === 0}
			<div
				class="rounded-[26px] border border-rose-300/60 bg-white/95 p-6 text-center shadow-lg dark:border-rose-400/30 dark:bg-[#230613]"
			>
				<p class="text-xs font-medium text-rose-600 dark:text-rose-200">{errorMsg}</p>
				<button
					type="button"
					onclick={loadBlockedUsers}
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
					class="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-300"
				>
					<ShieldCheck class="h-7 w-7" />
				</div>
				<h2 class="mt-3.5 text-sm font-extrabold text-zinc-900 dark:text-white">
					No blocked users
				</h2>
				<p class="mt-1 max-w-[250px] text-xs leading-relaxed text-zinc-500 dark:text-pink-200/55">
					You have not blocked anyone yet (0/{maxBlocked}). Blocked users can be unblocked here
					anytime.
				</p>
			</div>
		{:else}
			{#each items as user (user.uid)}
				{@const isFemale = user.gender?.toLowerCase() === 'female'}
				{@const isMale = user.gender?.toLowerCase() === 'male'}
				{@const isBusy = Boolean(unblockingUidMap[user.uid])}

				<div
					class="flex w-full items-center justify-between gap-3 rounded-[24px] border border-pink-200/75 bg-white/95 p-3.5 shadow-[0_10px_28px_rgba(255,46,147,0.07)] backdrop-blur-xl dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_16px_40px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.08)]"
				>
					<div class="flex min-w-0 flex-1 items-center gap-3">
						<div class="shrink-0">
							<AvatarFrame avatarUrl={user.avatarUrl} username={user.username} size="sm" />
						</div>

						<div class="min-w-0 flex-1">
							<div class="flex items-center gap-1.5">
								<p class="truncate text-[14px] font-extrabold text-zinc-900 dark:text-white">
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

					<button
						type="button"
						disabled={isBusy}
						onclick={() => handleUnblock(user)}
						class="inline-flex h-9 shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 text-xs font-bold text-rose-600 transition hover:bg-rose-100 active:scale-95 disabled:opacity-60 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
					>
						{#if isBusy}
							<Loader2 class="h-3.5 w-3.5 animate-spin" />
						{:else}
							<Ban class="h-3.5 w-3.5" />
							<span>Unblock</span>
						{/if}
					</button>
				</div>
			{/each}
		{/if}
	</main>
</div>
