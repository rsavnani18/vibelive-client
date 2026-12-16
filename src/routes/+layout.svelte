<script lang="ts">
	import './layout.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import { initSessionTheme } from '#lib/stores/theme.svelte';
	import { auth } from '#lib/firebase';
	import { onAuthStateChanged } from 'firebase/auth';
	import {
		getNotificationPromptStatus,
		initPushNotificationsIfGranted,
		requestAndInitPushNotifications
	} from '#lib/notifications';
	import { Bell, X } from '@lucide/svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const DISMISS_STORAGE_KEY = 'vibelive_push_prompt_dismissed_until';
	const DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000; // 3 days

	let isSignedIn = $state(false);
	let canPromptNotifications = $state(false);
	let isRequestingPermission = $state(false);

	let currentPath = $derived(page.url.pathname.replace(/\/+$/, '') || '/');
	let isAuthOrLegalRoute = $derived(
		currentPath === '/' ||
			currentPath.startsWith('/login') ||
			currentPath.startsWith('/onboarding') ||
			currentPath.startsWith('/legal')
	);

	let showNotificationPrompt = $derived(
		isSignedIn && canPromptNotifications && !isAuthOrLegalRoute
	);

	function isPromptSnoozed(): boolean {
		try {
			const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
			if (!raw) return false;
			return Date.now() < Number(raw);
		} catch {
			return false;
		}
	}

	function dismissNotificationPrompt() {
		canPromptNotifications = false;
		try {
			localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now() + DISMISS_COOLDOWN_MS));
		} catch {
			// Ignore storage errors
		}
	}

	async function handleAllowNotifications() {
		if (isRequestingPermission) return;
		isRequestingPermission = true;
		try {
			const result = await requestAndInitPushNotifications();
			canPromptNotifications = false;
			if (result !== 'granted') {
				dismissNotificationPrompt();
			}
		} finally {
			isRequestingPermission = false;
		}
	}

	function isEditableTarget(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		const tag = target.tagName;
		return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
	}

	onMount(() => {
		// Initialize session in default Light Mode on every fresh launch
		initSessionTheme();

		// Listen to Firebase Auth for push notification registration / optional prompt
		const unsubAuth = onAuthStateChanged(auth, async (user) => {
			if (!user) {
				isSignedIn = false;
				canPromptNotifications = false;
				return;
			}

			isSignedIn = true;
			const status = await getNotificationPromptStatus();

			if (status === 'granted') {
				canPromptNotifications = false;
				await initPushNotificationsIfGranted();
			} else if (status === 'prompt' && !isPromptSnoozed()) {
				canPromptNotifications = true;
			} else {
				canPromptNotifications = false;
			}
		});

		// 1. Disable long-press context menu (Download/Share/Copy image) except inside inputs
		const handleContextMenu = (e: MouseEvent) => {
			if (!isEditableTarget(e.target)) {
				e.preventDefault();
			}
		};

		// 2. Disable dragging images or links
		const handleDragStart = (e: DragEvent) => {
			if (e.target instanceof HTMLElement) {
				const tag = e.target.tagName;
				if (tag === 'IMG' || tag === 'A' || tag === 'SVG' || tag === 'VIDEO') {
					e.preventDefault();
				}
			}
		};

		// 3. Block multi-touch pinch-to-zoom on Android/iOS browsers & WebViews
		const handleTouchStart = (e: TouchEvent) => {
			if (e.touches.length > 1) {
				e.preventDefault();
			}
		};

		const handleTouchMove = (e: TouchEvent) => {
			if (e.touches.length > 1) {
				e.preventDefault();
			}
		};

		// 4. Block iOS Safari / WKWebView pinch gesture events
		const handleGesture = (e: Event) => {
			e.preventDefault();
		};

		// 5. Block Ctrl/Cmd + scroll wheel zoom on desktop/trackpad
		const handleWheel = (e: WheelEvent) => {
			if (e.ctrlKey || e.metaKey) {
				e.preventDefault();
			}
		};

		// 6. Block Ctrl/Cmd + (+ / - / 0) keyboard zoom shortcuts
		const handleKeyDown = (e: KeyboardEvent) => {
			if ((e.ctrlKey || e.metaKey) && ['+', '-', '=', '0'].includes(e.key)) {
				e.preventDefault();
			}
		};

		window.addEventListener('contextmenu', handleContextMenu);
		window.addEventListener('dragstart', handleDragStart);
		window.addEventListener('touchstart', handleTouchStart, { passive: false });
		window.addEventListener('touchmove', handleTouchMove, { passive: false });
		window.addEventListener('gesturestart', handleGesture, { passive: false });
		window.addEventListener('gesturechange', handleGesture, { passive: false });
		window.addEventListener('gestureend', handleGesture, { passive: false });
		window.addEventListener('wheel', handleWheel, { passive: false });
		window.addEventListener('keydown', handleKeyDown);

		return () => {
			unsubAuth();
			window.removeEventListener('contextmenu', handleContextMenu);
			window.removeEventListener('dragstart', handleDragStart);
			window.removeEventListener('touchstart', handleTouchStart);
			window.removeEventListener('touchmove', handleTouchMove);
			window.removeEventListener('gesturestart', handleGesture);
			window.removeEventListener('gesturechange', handleGesture);
			window.removeEventListener('gestureend', handleGesture);
			window.removeEventListener('wheel', handleWheel);
			window.removeEventListener('keydown', handleKeyDown);
		};
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<meta name="theme-color" content="#f8f5fb" />
</svelte:head>

{#if showNotificationPrompt}
	<div
		class="fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-[max(0.65rem,env(safe-area-inset-top))] select-none"
	>
		<div
			class="flex w-full max-w-[460px] items-center gap-3 rounded-[22px] border border-pink-200/85 bg-white/95 p-3 shadow-[0_14px_36px_rgba(255,46,147,0.16)] backdrop-blur-2xl dark:border-pink-300/25 dark:bg-[#230613]/95 dark:shadow-[0_18px_45px_rgba(0,0,0,0.75)]"
		>
			<div
				class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#ff2e93]/12 text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]"
			>
				<Bell class="h-5 w-5" />
			</div>

			<div class="min-w-0 flex-1">
				<p class="text-xs font-extrabold text-zinc-900 dark:text-white">
					Turn on Notifications
				</p>
				<p class="truncate text-[11px] text-zinc-500 dark:text-pink-200/65">
					Get instant alerts for new messages &amp; live updates
				</p>
			</div>

			<div class="flex shrink-0 items-center gap-1.5">
				<button
					type="button"
					disabled={isRequestingPermission}
					onclick={handleAllowNotifications}
					class="h-8 cursor-pointer rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-3 text-[11px] font-extrabold text-white shadow-sm transition active:scale-95 disabled:opacity-60"
				>
					{isRequestingPermission ? '...' : 'Allow'}
				</button>

				<button
					type="button"
					onclick={dismissNotificationPrompt}
					aria-label="Dismiss notification prompt"
					class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-zinc-400 transition hover:bg-pink-50 hover:text-zinc-700 dark:text-pink-200/50 dark:hover:bg-white/10 dark:hover:text-white"
				>
					<X class="h-4 w-4" />
				</button>
			</div>
		</div>
	</div>
{/if}

{@render children()}
