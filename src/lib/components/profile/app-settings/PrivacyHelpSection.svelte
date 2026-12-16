<script lang="ts">
	import { goto } from '$app/navigation';
	import { isNativeApp } from '#lib/auth';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import {
		Ban,
		ChevronRight,
		FileText,
		Headphones,
		Info,
		Shield
	} from '@lucide/svelte';

	const SUPPORT_EMAIL = 'codevix26@gmail.com';
	const NATIVE_WEB_ORIGIN = 'https://vibelive.pro';

	let {
		userId = ''
	}: {
		userId?: string;
	} = $props();

	function triggerHaptic() {
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
	}

	function handleOpenBlockedUsers() {
		triggerHaptic();
		void goto('/profile/app-settings/blocked-users');
	}

	function handleOpenExternalPage(path: '/privacy' | '/terms' | '/about') {
		triggerHaptic();
		const baseOrigin = isNativeApp() ? NATIVE_WEB_ORIGIN : window.location.origin;
		const fullUrl = `${baseOrigin}${path}`;

		// Opens external system browser both in Web and Capacitor Android/iOS APK
		const opened = window.open(fullUrl, isNativeApp() ? '_system' : '_blank', 'noopener,noreferrer');
		if (!opened) {
			const link = document.createElement('a');
			link.href = fullUrl;
			link.target = '_blank';
			link.rel = 'noopener noreferrer';
			document.body.appendChild(link);
			link.click();
			link.remove();
		}
	}

	function handleOpenSupport() {
		triggerHaptic();
		const subjectText = userId ? `Regarding ${userId}` : 'Regarding VibeLive Support';
		const mailtoHref = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subjectText)}`;

		const anchor = document.createElement('a');
		anchor.href = mailtoHref;
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
	}
</script>

<section class="space-y-2">
	<h3
		class="px-1.5 text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/50"
	>
		Privacy &amp; Help
	</h3>

	<div
		class="divide-y divide-pink-100 overflow-hidden rounded-[24px] border border-pink-200/70 bg-white/95 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:divide-pink-300/10 dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
	>
		<!-- 1. Blocked Users (Stays inside app / Capacitor WebView) -->
		<button
			type="button"
			onclick={handleOpenBlockedUsers}
			class="flex w-full cursor-pointer touch-manipulation items-center justify-between px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
		>
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300"
				>
					<Ban class="h-[18px] w-[18px]" />
				</span>
				<span class="text-sm font-semibold text-zinc-900 dark:text-white">Blocked Users</span>
			</div>
			<ChevronRight class="h-4 w-4 text-zinc-400 dark:text-pink-200/45" />
		</button>

		<!-- 2. Privacy Policy (External Browser -> /privacy) -->
		<button
			type="button"
			onclick={() => handleOpenExternalPage('/privacy')}
			class="flex w-full cursor-pointer touch-manipulation items-center justify-between px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
		>
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/12 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300"
				>
					<Shield class="h-[18px] w-[18px]" />
				</span>
				<span class="text-sm font-semibold text-zinc-900 dark:text-white">Privacy Policy</span>
			</div>
			<ChevronRight class="h-4 w-4 text-zinc-400 dark:text-pink-200/45" />
		</button>

		<!-- 3. Terms & Conditions (External Browser -> /terms) -->
		<button
			type="button"
			onclick={() => handleOpenExternalPage('/terms')}
			class="flex w-full cursor-pointer touch-manipulation items-center justify-between px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
		>
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300"
				>
					<FileText class="h-[18px] w-[18px]" />
				</span>
				<span class="text-sm font-semibold text-zinc-900 dark:text-white"
					>Terms &amp; Conditions</span
				>
			</div>
			<ChevronRight class="h-4 w-4 text-zinc-400 dark:text-pink-200/45" />
		</button>

		<!-- 4. About Us (External Browser -> /about) -->
		<button
			type="button"
			onclick={() => handleOpenExternalPage('/about')}
			class="flex w-full cursor-pointer touch-manipulation items-center justify-between px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
		>
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/12 text-teal-600 dark:bg-teal-500/20 dark:text-teal-300"
				>
					<Info class="h-[18px] w-[18px]" />
				</span>
				<span class="text-sm font-semibold text-zinc-900 dark:text-white">About Us</span>
			</div>
			<ChevronRight class="h-4 w-4 text-zinc-400 dark:text-pink-200/45" />
		</button>

		<!-- 5. Support (Opens Gmail/Mail client -> codevix26@gmail.com, subject: Regarding {userId}) -->
		<button
			type="button"
			onclick={handleOpenSupport}
			class="flex w-full cursor-pointer touch-manipulation items-center justify-between px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
		>
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/12 text-orange-600 dark:bg-orange-500/20 dark:text-orange-300"
				>
					<Headphones class="h-[18px] w-[18px]" />
				</span>
				<span class="text-sm font-semibold text-zinc-900 dark:text-white">Support</span>
			</div>
			<ChevronRight class="h-4 w-4 text-zinc-400 dark:text-pink-200/45" />
		</button>
	</div>
</section>
