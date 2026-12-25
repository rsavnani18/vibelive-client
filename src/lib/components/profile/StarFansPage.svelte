<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { apiFetch } from '#lib/apiConfig';
	import { auth } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import type { BackendBadgeStyle } from '#lib/stores/levelBadges.svelte';
	import LevelPill from './LevelPill.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { ChevronLeft, Crown, Gem, Loader2, RefreshCw, Trophy, UserRound } from '@lucide/svelte';

	interface StarFanItem {
		rank: number;
		username: string;
		avatarUrl: string;
		richLevel: number;
		richBadge?: BackendBadgeStyle;
		totalDiamonds: number;
	}

	let {
		userIdParam = 'me'
	}: {
		userIdParam?: string;
	} = $props();

	let username = $state('');
	let fans = $state<StarFanItem[]>([]);
	let isLoading = $state(true);
	let errorMsg = $state('');

	let rank1 = $derived(fans[0] ?? null);
	let rank2 = $derived(fans[1] ?? null);
	let rank3 = $derived(fans[2] ?? null);
	let restFans = $derived(fans.slice(3));

	function formatDiamonds(val: number): string {
		return Math.max(0, Math.floor(Number(val) || 0)).toLocaleString('en-IN');
	}

	function handleBack() {
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		if (typeof window !== 'undefined' && window.history.length > 1) {
			window.history.back();
		} else {
			void goto(userIdParam === 'me' ? '/profile/my-profile' : `/u/${userIdParam}`);
		}
	}

	async function loadStarFans() {
		isLoading = true;
		errorMsg = '';

		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		try {
			const idToken = await currentUser.getIdToken();
			const target = (userIdParam || 'me').trim() || 'me';
			const res = await apiFetch(`/users/profile/${encodeURIComponent(target)}/star-fans`, {
				headers: {
					Authorization: `Bearer ${idToken}`
				}
			});
			const data = await res.json().catch(() => ({}));

			if (res.status === 401) {
				await logoutUser();
				await goto('/login', { replace: true });
				return;
			}
			if (!res.ok) {
				throw new Error(data.error || 'Unable to load Star Fans.');
			}

			username = String(data.username ?? '');
			fans = Array.isArray(data.fans)
				? data.fans.map((f: Record<string, unknown>, idx: number) => ({
						rank: Math.max(1, Number(f?.rank ?? idx + 1)),
						username: String(f?.username ?? 'User').trim() || 'User',
						avatarUrl: String(f?.avatarUrl ?? '').trim(),
						richLevel: Math.max(0, Number(f?.richLevel ?? 0)),
						richBadge: (f?.richBadge as BackendBadgeStyle | undefined) ?? undefined,
						totalDiamonds: Math.max(0, Number(f?.totalDiamonds ?? 0))
					}))
				: [];
		} catch (err: unknown) {
			errorMsg = err instanceof Error ? err.message : 'Unable to load Star Fans.';
		} finally {
			isLoading = false;
		}
	}

	onMount(() => {
		const unsub = onAuthStateChanged(auth, async (user) => {
			unsub();
			if (!user) {
				await goto('/login', { replace: true });
				return;
			}
			await loadStarFans();
		});
		return () => unsub();
	});
</script>

<div
	class="min-h-dvh bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
>
	<!-- Sticky Header -->
	<header
		class="sticky top-0 z-30 border-b border-pink-200/70 bg-white/95 backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#220512]/92"
	>
		<div
			class="mx-auto flex w-full max-w-[480px] items-center justify-between gap-3 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3"
		>
			<button
				type="button"
				onclick={handleBack}
				aria-label="Go back"
				class="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-pink-50 text-zinc-800 transition hover:bg-pink-100 active:scale-90 dark:bg-white/10 dark:text-white"
			>
				<ChevronLeft class="h-5 w-5 stroke-[2.4]" />
			</button>

			<div class="min-w-0 flex-1 text-center">
				<h1 class="truncate text-[15px] font-black tracking-tight text-zinc-900 dark:text-white">
					Star Fans
				</h1>
				{#if username}
					<p class="truncate text-[11px] font-semibold text-zinc-500 dark:text-pink-200/70">
						{username}
					</p>
				{/if}
			</div>

			<span class="h-9 w-9 shrink-0"></span>
		</div>
	</header>

	<main class="mx-auto w-full max-w-[480px] px-4 pt-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
		{#if isLoading}
			<div
				class="flex h-[55dvh] flex-col items-center justify-center gap-2.5 text-zinc-500 dark:text-pink-200/75"
			>
				<Loader2 class="h-7 w-7 animate-spin text-amber-500 dark:text-[#ffd34d]" />
				<p class="text-xs font-bold">Loading Star Fans...</p>
			</div>
		{:else if errorMsg}
			<div class="flex h-[55dvh] flex-col items-center justify-center gap-3 text-center">
				<p class="text-xs font-semibold text-rose-600 dark:text-rose-300">{errorMsg}</p>
				<button
					type="button"
					onclick={() => void loadStarFans()}
					class="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ff2e93] to-[#ff6f91] px-5 py-2 text-xs font-extrabold text-white shadow-md active:scale-95"
				>
					<RefreshCw class="h-3.5 w-3.5" />
					<span>Retry</span>
				</button>
			</div>
		{:else if fans.length === 0}
			<div
				class="mt-10 flex flex-col items-center justify-center rounded-3xl border border-dashed border-pink-200 bg-white px-6 py-14 text-center shadow-xs dark:border-pink-300/25 dark:bg-white/[0.04]"
			>
				<div
					class="flex h-14 w-14 items-center justify-center rounded-2xl bg-pink-100 text-amber-500 dark:bg-[#ff2e93]/20 dark:text-amber-300"
				>
					<Trophy class="h-7 w-7" />
				</div>
				<h2 class="mt-4 text-sm font-extrabold text-zinc-900 dark:text-white">No Star Fans yet</h2>
				<p class="mt-1 max-w-[240px] text-xs text-zinc-500 dark:text-pink-200/65">
					Top supporters who send gifts will be ranked here.
				</p>
			</div>
		{:else}
			<!-- TOP 3 PODIUM: 2 (Left) | 1 (Center Elevated) | 3 (Right) -->
			<div class="grid grid-cols-3 items-end gap-2 pt-3 pb-5">
				<!-- Rank 2 (Left) -->
				<div class="flex flex-col items-center">
					{#if rank2}
						<div class="relative">
							<div
								class="h-16 w-16 overflow-hidden rounded-full border-[3px] border-slate-300 bg-pink-50 shadow-[0_6px_16px_rgba(148,163,184,0.35)] dark:border-slate-200 dark:bg-[#2d0a1f] dark:shadow-[0_0_16px_rgba(226,232,240,0.35)]"
							>
								{#if rank2.avatarUrl}
									<img
										src={rank2.avatarUrl}
										alt=""
										draggable="false"
										class="h-full w-full object-cover"
									/>
								{:else}
									<div class="flex h-full w-full items-center justify-center">
										<UserRound class="h-7 w-7 text-zinc-400 dark:text-white/60" />
									</div>
								{/if}
							</div>
							<span
								class="absolute -bottom-2 left-1/2 flex h-5 min-w-5 -translate-x-1/2 items-center justify-center rounded-full border border-white bg-gradient-to-b from-slate-100 to-slate-400 px-1.5 text-[10px] font-black text-zinc-900 shadow"
							>
								2
							</span>
						</div>

						<div
							class="mt-3 flex w-full flex-col items-center rounded-2xl border border-slate-200/90 bg-white/95 px-2 pt-2.5 pb-3 text-center shadow-[0_8px_20px_rgba(15,23,42,0.06)] dark:border-slate-200/25 dark:bg-gradient-to-b dark:from-white/12 dark:to-white/[0.04] dark:shadow-none"
						>
							<p class="w-full truncate text-xs font-extrabold text-zinc-900 dark:text-white">
								{rank2.username}
							</p>
							<div class="mt-1">
								<LevelPill
									kind="rich"
									level={rank2.richLevel}
									badgeStyle={rank2.richBadge ?? null}
								/>
							</div>
							<p
								class="mt-1.5 inline-flex items-center gap-1 text-[11px] font-black text-amber-600 tabular-nums dark:text-[#ffd34d]"
							>
								<Gem class="h-3 w-3 shrink-0 text-amber-500 dark:text-[#ffd34d]" />
								<span class="truncate">{formatDiamonds(rank2.totalDiamonds)}</span>
							</p>
						</div>
					{/if}
				</div>

				<!-- Rank 1 (Center Elevated) -->
				<div class="-mt-5 flex flex-col items-center">
					{#if rank1}
						<div class="relative">
							<Crown
								class="mx-auto mb-1 h-6 w-6 fill-amber-400 text-amber-500 drop-shadow-[0_2px_8px_rgba(245,158,11,0.55)] dark:fill-amber-300 dark:text-amber-300 dark:drop-shadow-[0_2px_10px_rgba(251,191,36,0.75)]"
							/>
							<div
								class="h-20 w-20 overflow-hidden rounded-full border-[3px] border-amber-400 bg-amber-50 shadow-[0_8px_22px_rgba(245,158,11,0.38)] dark:border-amber-300 dark:bg-[#3a0c26] dark:shadow-[0_0_24px_rgba(251,191,36,0.55)]"
							>
								{#if rank1.avatarUrl}
									<img
										src={rank1.avatarUrl}
										alt=""
										draggable="false"
										class="h-full w-full object-cover"
									/>
								{:else}
									<div class="flex h-full w-full items-center justify-center">
										<UserRound class="h-8 w-8 text-amber-500/70 dark:text-white/65" />
									</div>
								{/if}
							</div>
							<span
								class="absolute -bottom-2 left-1/2 flex h-6 min-w-6 -translate-x-1/2 items-center justify-center rounded-full border border-amber-100 bg-gradient-to-b from-amber-200 to-amber-500 px-1.5 text-[11px] font-black text-[#2b0b18] shadow"
							>
								1
							</span>
						</div>

						<div
							class="mt-3.5 flex w-full flex-col items-center rounded-2xl border border-amber-300/85 bg-gradient-to-b from-amber-50 via-white to-pink-50/75 px-2 pt-3 pb-3.5 text-center shadow-[0_10px_24px_rgba(245,158,11,0.16)] dark:border-amber-300/45 dark:from-amber-400/20 dark:via-[#ff2e93]/15 dark:to-white/[0.06] dark:shadow-[0_10px_24px_rgba(0,0,0,0.35)]"
						>
							<p class="w-full truncate text-[13px] font-black text-zinc-900 dark:text-white">
								{rank1.username}
							</p>
							<div class="mt-1">
								<LevelPill
									kind="rich"
									level={rank1.richLevel}
									badgeStyle={rank1.richBadge ?? null}
								/>
							</div>
							<p
								class="mt-2 inline-flex items-center gap-1 text-xs font-black text-amber-600 tabular-nums dark:text-[#ffd34d]"
							>
								<Gem class="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-[#ffd34d]" />
								<span class="truncate">{formatDiamonds(rank1.totalDiamonds)}</span>
							</p>
						</div>
					{/if}
				</div>

				<!-- Rank 3 (Right) -->
				<div class="flex flex-col items-center">
					{#if rank3}
						<div class="relative">
							<div
								class="h-16 w-16 overflow-hidden rounded-full border-[3px] border-amber-500 bg-orange-50 shadow-[0_6px_16px_rgba(217,119,6,0.3)] dark:border-amber-600 dark:bg-[#2d0a1f] dark:shadow-[0_0_16px_rgba(217,119,6,0.35)]"
							>
								{#if rank3.avatarUrl}
									<img
										src={rank3.avatarUrl}
										alt=""
										draggable="false"
										class="h-full w-full object-cover"
									/>
								{:else}
									<div class="flex h-full w-full items-center justify-center">
										<UserRound class="h-7 w-7 text-amber-600/60 dark:text-white/60" />
									</div>
								{/if}
							</div>
							<span
								class="absolute -bottom-2 left-1/2 flex h-5 min-w-5 -translate-x-1/2 items-center justify-center rounded-full border border-amber-200/80 bg-gradient-to-b from-amber-500 to-amber-800 px-1.5 text-[10px] font-black text-white shadow"
							>
								3
							</span>
						</div>

						<div
							class="mt-3 flex w-full flex-col items-center rounded-2xl border border-amber-300/70 bg-white/95 px-2 pt-2.5 pb-3 text-center shadow-[0_8px_20px_rgba(217,119,6,0.08)] dark:border-amber-600/35 dark:bg-gradient-to-b dark:from-white/12 dark:to-white/[0.04] dark:shadow-none"
						>
							<p class="w-full truncate text-xs font-extrabold text-zinc-900 dark:text-white">
								{rank3.username}
							</p>
							<div class="mt-1">
								<LevelPill
									kind="rich"
									level={rank3.richLevel}
									badgeStyle={rank3.richBadge ?? null}
								/>
							</div>
							<p
								class="mt-1.5 inline-flex items-center gap-1 text-[11px] font-black text-amber-600 tabular-nums dark:text-[#ffd34d]"
							>
								<Gem class="h-3 w-3 shrink-0 text-amber-500 dark:text-[#ffd34d]" />
								<span class="truncate">{formatDiamonds(rank3.totalDiamonds)}</span>
							</p>
						</div>
					{/if}
				</div>
			</div>

			<!-- RANK 4, 5, 6, 7, 8... LIST (Non-clickable, no User ID) -->
			{#if restFans.length > 0}
				<div class="space-y-2">
					{#each restFans as fan (fan.rank)}
						<div
							class="flex items-center justify-between gap-3 rounded-2xl border border-pink-200/75 bg-white/95 px-3.5 py-2.5 shadow-[0_6px_18px_rgba(255,46,147,0.06)] dark:border-white/10 dark:bg-white/[0.06] dark:shadow-none"
						>
							<div class="flex min-w-0 items-center gap-3">
								<span
									class="w-6 shrink-0 text-center text-xs font-black text-zinc-500 tabular-nums dark:text-pink-200/75"
								>
									{fan.rank}
								</span>

								<div
									class="h-11 w-11 shrink-0 overflow-hidden rounded-full border border-pink-200/80 bg-pink-50 dark:border-white/20 dark:bg-[#2d0a1f]"
								>
									{#if fan.avatarUrl}
										<img
											src={fan.avatarUrl}
											alt=""
											draggable="false"
											class="h-full w-full object-cover"
										/>
									{:else}
										<div class="flex h-full w-full items-center justify-center">
											<UserRound class="h-5 w-5 text-zinc-400 dark:text-white/60" />
										</div>
									{/if}
								</div>

								<div class="min-w-0">
									<p class="truncate text-[13px] font-extrabold text-zinc-900 dark:text-white">
										{fan.username}
									</p>
									<div class="mt-1">
										<LevelPill
											kind="rich"
											level={fan.richLevel}
											badgeStyle={fan.richBadge ?? null}
										/>
									</div>
								</div>
							</div>

							<div class="shrink-0 text-right">
								<p
									class="inline-flex items-center gap-1 text-xs font-black text-amber-600 tabular-nums dark:text-[#ffd34d]"
								>
									<Gem class="h-3.5 w-3.5 text-amber-500 dark:text-[#ffd34d]" />
									<span>{formatDiamonds(fan.totalDiamonds)}</span>
								</p>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		{/if}
	</main>
</div>
