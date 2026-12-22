<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { apiFetch } from '#lib/apiConfig';
	import { auth } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import type { ReceivedGiftItem } from './GiftReceivedPreview.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { ChevronLeft, Gift, Loader2, RefreshCw } from '@lucide/svelte';

	let {
		userIdParam = 'me'
	}: {
		userIdParam?: string;
	} = $props();

	let username = $state('');
	let totalGiftCount = $state(0);
	let gifts = $state<ReceivedGiftItem[]>([]);
	let isLoading = $state(true);
	let errorMsg = $state('');

	function formatCount(val: number): string {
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

	async function loadGiftWall() {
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
			const res = await apiFetch(`/users/profile/${encodeURIComponent(target)}/gifts`, {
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
				throw new Error(data.error || 'Unable to load gift wall.');
			}

			username = String(data.username ?? '');
			totalGiftCount = Math.max(0, Number(data.totalGiftCount ?? 0));
			gifts = Array.isArray(data.gifts)
				? data.gifts
						.map((g: Record<string, unknown>) => ({
							id: String(g?.id ?? ''),
							name: String(g?.name ?? 'Gift'),
							imageUrl: String(g?.imageUrl ?? ''),
							count: Math.max(0, Number(g?.count ?? 0))
						}))
						.filter((item: ReceivedGiftItem) => item.id && item.count > 0)
				: [];
		} catch (err: unknown) {
			errorMsg = err instanceof Error ? err.message : 'Unable to load gift wall.';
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
			await loadGiftWall();
		});
		return () => unsub();
	});
</script>

<div class="min-h-dvh bg-[#faf6fc] text-zinc-900 dark:bg-[#1a040e] dark:text-white">
	<!-- Sticky Header -->
	<header
		class="sticky top-0 z-30 border-b border-pink-100/90 bg-white/92 backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#220512]/92"
	>
		<div
			class="mx-auto flex w-full max-w-[480px] items-center justify-between gap-3 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3"
		>
			<button
				type="button"
				onclick={handleBack}
				aria-label="Go back"
				class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pink-50 text-zinc-800 transition active:scale-90 dark:bg-white/10 dark:text-white"
			>
				<ChevronLeft class="h-5 w-5 stroke-[2.4]" />
			</button>

			<div class="min-w-0 flex-1 text-center">
				<h1 class="truncate text-[15px] font-black tracking-tight">Gift Received</h1>
				{#if username}
					<p class="truncate text-[11px] font-semibold text-zinc-500 dark:text-pink-200/65">
						{username}
					</p>
				{/if}
			</div>

			<span class="h-9 w-9 shrink-0"></span>
		</div>
	</header>

	<main class="mx-auto w-full max-w-[480px] px-4 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
		{#if isLoading}
			<div class="flex h-[55dvh] flex-col items-center justify-center gap-2.5 text-zinc-500 dark:text-pink-200/70">
				<Loader2 class="h-7 w-7 animate-spin text-[#ff2e93]" />
				<p class="text-xs font-bold">Loading gift wall...</p>
			</div>
		{:else if errorMsg}
			<div class="flex h-[55dvh] flex-col items-center justify-center gap-3 text-center">
				<p class="text-xs font-semibold text-rose-500 dark:text-rose-300">{errorMsg}</p>
				<button
					type="button"
					onclick={() => void loadGiftWall()}
					class="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ff2e93] to-[#ff6f91] px-5 py-2 text-xs font-extrabold text-white shadow-md active:scale-95"
				>
					<RefreshCw class="h-3.5 w-3.5" />
					<span>Retry</span>
				</button>
			</div>
		{:else if gifts.length === 0}
			<div
				class="mt-10 flex flex-col items-center justify-center rounded-3xl border border-dashed border-pink-200 bg-white px-6 py-14 text-center dark:border-pink-300/20 dark:bg-[#250715]/80"
			>
				<div
					class="flex h-14 w-14 items-center justify-center rounded-2xl bg-pink-100 text-[#ff2e93] dark:bg-[#ff2e93]/15 dark:text-[#ff5ca8]"
				>
					<Gift class="h-7 w-7" />
				</div>
				<h2 class="mt-4 text-sm font-extrabold">No gifts received yet</h2>
				<p class="mt-1 max-w-[240px] text-xs text-zinc-500 dark:text-pink-200/60">
					Gifts received in live party rooms will appear here with total counts.
				</p>
			</div>
		{:else}
			<!-- Summary Banner -->
			<div
				class="mb-4 flex items-center justify-between rounded-2xl border border-pink-200/80 bg-gradient-to-r from-[#ff2e93]/10 via-pink-50 to-purple-50 px-4 py-3 dark:border-pink-300/20 dark:from-[#ff2e93]/20 dark:via-[#2c091a] dark:to-[#22071b]"
			>
				<div class="flex items-center gap-2.5">
					<div class="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#ff2e93] to-[#ff6f91] text-white shadow-sm">
						<Gift class="h-4 w-4" />
					</div>
					<div>
						<p class="text-[11px] font-bold text-zinc-500 dark:text-pink-200/70">Total Gifts Received</p>
						<p class="text-base leading-tight font-black text-zinc-900 tabular-nums dark:text-white">
							{formatCount(totalGiftCount)}
						</p>
					</div>
				</div>

				<span class="rounded-full bg-white/85 px-3 py-1 text-[11px] font-extrabold text-[#ff2e93] shadow-xs dark:bg-white/10 dark:text-pink-200">
					{gifts.length} {gifts.length === 1 ? 'Type' : 'Types'}
				</span>
			</div>

			<!-- 3-Column Gift Wall Grid (Thumbnail + Name + Total Count only) -->
			<div class="grid grid-cols-3 gap-3">
				{#each gifts as gift (gift.id)}
					<div
						class="flex flex-col items-center rounded-2xl border border-pink-100 bg-white px-2.5 py-3 shadow-xs dark:border-pink-300/15 dark:bg-[#2a0717]/90"
					>
						<div class="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-pink-50/70 p-1.5 dark:bg-white/5">
							{#if gift.imageUrl}
								<img
									src={gift.imageUrl}
									alt={gift.name}
									draggable="false"
									class="h-full w-full object-contain drop-shadow-sm"
								/>
							{:else}
								<Gift class="h-8 w-8 text-[#ff4da6]" />
							{/if}
						</div>

						<p class="mt-2 w-full truncate text-center text-xs font-bold text-zinc-700 dark:text-pink-100/90">
							{gift.name}
						</p>

						<span
							class="mt-1 rounded-full bg-pink-100/90 px-2.5 py-0.5 text-xs font-black text-[#ff2e93] tabular-nums dark:bg-[#ff2e93]/20 dark:text-[#ff70b8]"
						>
							x{formatCount(gift.count)}
						</span>
					</div>
				{/each}
			</div>
		{/if}
	</main>
</div>
