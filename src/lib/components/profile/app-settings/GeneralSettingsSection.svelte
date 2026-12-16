<script lang="ts">
	import { onMount } from 'svelte';
	import { isDarkMode, setDarkMode } from '#lib/stores/theme.svelte';
	import {
		calculateAppCacheBytes,
		clearAppCache,
		formatCacheSize
	} from '#lib/utils/cache';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import { ChevronRight, Database, Globe, Loader2, Moon } from '@lucide/svelte';

	let cacheBytes = $state(0);
	let isClearingCache = $state(false);
	let cacheClearedToast = $state('');

	let formattedCache = $derived(formatCacheSize(cacheBytes));
	let darkEnabled = $derived(isDarkMode());

	async function refreshCacheSize() {
		cacheBytes = await calculateAppCacheBytes();
	}

	onMount(() => {
		void refreshCacheSize();
	});

	async function handleClearCache() {
		if (isClearingCache) return;
		isClearingCache = true;
		cacheClearedToast = '';
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});

		try {
			cacheBytes = await clearAppCache();
			cacheClearedToast = 'Cache cleared successfully';
			void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
			setTimeout(() => {
				cacheClearedToast = '';
			}, 2200);
		} finally {
			isClearingCache = false;
		}
	}

	function handleToggleDarkMode() {
		const next = !darkEnabled;
		setDarkMode(next);
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
	}
</script>

<section class="space-y-2">
	<h3
		class="px-1.5 text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/50"
	>
		General
	</h3>

	{#if cacheClearedToast}
		<div
			class="rounded-2xl border border-emerald-400/35 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
		>
			{cacheClearedToast}
		</div>
	{/if}

	<div
		class="divide-y divide-pink-100 overflow-hidden rounded-[24px] border border-pink-200/70 bg-white/95 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:divide-pink-300/10 dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
	>
		<!-- 1. App Language: Automatic (Strictly Non-Clickable) -->
		<div class="flex items-center justify-between px-4 py-3.5">
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300"
				>
					<Globe class="h-[18px] w-[18px]" />
				</span>
				<span class="text-sm font-semibold text-zinc-900 dark:text-white">App Language</span>
			</div>

			<span class="text-xs font-semibold text-zinc-400 dark:text-pink-200/55">Automatic</span>
		</div>

		<!-- 2. Clear Cache (Browser & Capacitor WebView Cache + Live Count) -->
		<button
			type="button"
			disabled={isClearingCache}
			onclick={handleClearCache}
			class="flex w-full cursor-pointer touch-manipulation items-center justify-between px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] disabled:opacity-60 dark:hover:bg-white/5"
		>
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300"
				>
					{#if isClearingCache}
						<Loader2 class="h-[18px] w-[18px] animate-spin" />
					{:else}
						<Database class="h-[18px] w-[18px]" />
					{/if}
				</span>
				<span class="text-sm font-semibold text-zinc-900 dark:text-white">Clear Cache</span>
			</div>

			<div class="flex items-center gap-1.5">
				<span class="font-mono text-xs font-semibold text-zinc-500 dark:text-pink-200/65">
					{isClearingCache ? 'Clearing...' : formattedCache}
				</span>
				<ChevronRight class="h-4 w-4 text-zinc-400 dark:text-pink-200/45" />
			</div>
		</button>

		<!-- 3. Dark Mode (In-memory session toggle; resets to Light Mode on fresh app start) -->
		<div class="flex items-center justify-between px-4 py-3.5">
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/12 text-purple-600 dark:bg-purple-500/20 dark:text-purple-300"
				>
					<Moon class="h-[18px] w-[18px]" />
				</span>
				<span class="text-sm font-semibold text-zinc-900 dark:text-white">Dark Mode</span>
			</div>

			<button
				type="button"
				role="switch"
				aria-checked={darkEnabled}
				aria-label="Toggle dark mode"
				onclick={handleToggleDarkMode}
				class="relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 outline-none {darkEnabled
					? 'bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] shadow-[0_0_12px_rgba(255,46,147,0.45)]'
					: 'bg-zinc-300 dark:bg-white/15'}"
			>
				<span
					class="h-6 w-6 rounded-full bg-white shadow-md transition-transform duration-200 {darkEnabled
						? 'translate-x-5'
						: 'translate-x-0'}"
				></span>
			</button>
		</div>
	</div>
</section>
