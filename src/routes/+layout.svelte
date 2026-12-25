<script lang="ts">
	import './layout.css';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import PartyPipOverlay from '#lib/components/party/PartyPipOverlay.svelte';
	import { preloadPartyEmojis } from '#lib/partyEmojis';
	import { resyncNativePartyRoomOnForeground, syncNativePartyRoom } from '#lib/partyNative';
	import { partySession } from '#lib/stores/partySession.svelte';
	import { initSessionTheme } from '#lib/stores/theme.svelte';
	import { auth } from '#lib/firebase';
	import {
		getAppConfig,
		getApkUpdateState,
		initRemoteConfig,
		refreshRemoteConfig,
		type ApkUpdateState
	} from '#lib/apiConfig';
	import { onAuthStateChanged } from 'firebase/auth';
	import {
		bindNativePushWindowBridges,
		consumeNativePendingRoute,
		getNotificationPromptStatus,
		initPushNotificationsIfGranted,
		requestAndInitPushNotifications,
		setForegroundNotificationHandler,
		type ForegroundPushBanner
	} from '#lib/notifications';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { Bell, Download, RefreshCw, Wrench, X } from '@lucide/svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const DISMISS_STORAGE_KEY = 'vibelive_push_prompt_dismissed_until';
	const DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;

	let isSignedIn = $state(false);
	let canPromptNotifications = $state(false);
	let isRequestingPermission = $state(false);

	let activeBanner = $state<ForegroundPushBanner | null>(null);
	let bannerTimer: ReturnType<typeof setTimeout> | null = null;

	let maintenanceMode = $state(false);
	let maintenanceMessage = $state('VibeLive is undergoing quick maintenance. Please try again shortly.');
	let checkingMaintenance = $state(false);

	let updateState = $state<ApkUpdateState>({
		show: false,
		force: false,
		installedVersion: '',
		targetVersion: '',
		downloadUrl: '',
		message: ''
	});
	let dismissedOptionalVersion = $state<string | null>(null);

	let currentPath = $derived(page.url.pathname.replace(/\/+$/, '') || '/');
	let isAuthOrLegalRoute = $derived(
		currentPath === '/' ||
			currentPath.startsWith('/login') ||
			currentPath.startsWith('/onboarding') ||
			currentPath.startsWith('/legal')
	);

	let showUpdatePopup = $derived(
		!maintenanceMode &&
			updateState.show &&
			(updateState.force || dismissedOptionalVersion !== updateState.targetVersion)
	);

	let showNotificationPrompt = $derived(
		!maintenanceMode &&
			!showUpdatePopup &&
			isSignedIn &&
			canPromptNotifications &&
			!isAuthOrLegalRoute &&
			!activeBanner
	);

	// Keep screen awake & run Android Foreground Service whenever user is in an active Party Room
	$effect(() => {
		const activeRoom = partySession.room;
		if (!activeRoom) {
			syncNativePartyRoom({ active: false });
			return;
		}

		const seat = partySession.mySeat;
		const micActive = Boolean(
			seat && !seat.muted && !seat.mutedByOwner && partySession.audioState === 'connected'
		);
		const roomTitle = activeRoom.ownerUsername
			? `${activeRoom.ownerUsername}'s Party Room`
			: 'VibeLive Party Room';

		syncNativePartyRoom({
			active: true,
			roomId: activeRoom.roomId,
			roomTitle,
			micActive
		});
	});

	async function syncRemoteFlags(force = false) {
		const cfg = force ? await refreshRemoteConfig(true) : await initRemoteConfig();
		maintenanceMode = cfg.maintenanceMode;
		maintenanceMessage = cfg.maintenanceMessage;
		updateState = await getApkUpdateState(cfg);
	}

	async function handleMaintenanceRetry() {
		if (checkingMaintenance) return;
		checkingMaintenance = true;
		try {
			await syncRemoteFlags(true);
		} finally {
			checkingMaintenance = false;
		}
	}

	function handleOpenUpdateUrl() {
		if (!updateState.downloadUrl) return;
		window.open(updateState.downloadUrl, '_blank', 'noopener,noreferrer');
	}

	function handleDismissOptionalUpdate() {
		if (!updateState.force) {
			dismissedOptionalVersion = updateState.targetVersion;
		}
	}

	function showInAppBanner(banner: ForegroundPushBanner) {
		if (bannerTimer) clearTimeout(bannerTimer);
		activeBanner = banner;
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});

		bannerTimer = setTimeout(() => {
			activeBanner = null;
			bannerTimer = null;
		}, 4200);
	}

	function closeInAppBanner() {
		if (bannerTimer) {
			clearTimeout(bannerTimer);
			bannerTimer = null;
		}
		activeBanner = null;
	}

	async function handleBannerTap() {
		if (!activeBanner) return;
		const route = activeBanner.route || '/home';
		closeInAppBanner();
		await goto(route);
	}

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
		initSessionTheme();

		const cached = getAppConfig();
		maintenanceMode = cached.maintenanceMode;
		maintenanceMessage = cached.maintenanceMessage;
		void syncRemoteFlags(false);

		const emojiPreloadTimer = setTimeout(() => {
			void preloadPartyEmojis();
		}, 1200);

		setForegroundNotificationHandler((banner) => {
			if (!isAuthOrLegalRoute && !maintenanceMode) {
				showInAppBanner(banner);
			}
		});
		bindNativePushWindowBridges();

		// Handle notification tap when APK was closed (cold start)
		const pendingRoute = consumeNativePendingRoute();
		if (pendingRoute) {
			setTimeout(() => {
				void goto(pendingRoute);
			}, 50);
		}

		const unsubAuth = onAuthStateChanged(auth, async (user) => {
			if (!user) {
				isSignedIn = false;
				canPromptNotifications = false;
				closeInAppBanner();
				partySession.resetAfterSignOut();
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

		const handleVisibilityChange = () => {
			if (document.visibilityState === 'visible') {
				resyncNativePartyRoomOnForeground();
			}
		};

		const handleContextMenu = (e: MouseEvent) => {
			if (!isEditableTarget(e.target)) {
				e.preventDefault();
			}
		};

		const handleDragStart = (e: DragEvent) => {
			if (e.target instanceof HTMLElement) {
				const tag = e.target.tagName;
				if (tag === 'IMG' || tag === 'A' || tag === 'SVG' || tag === 'VIDEO') {
					e.preventDefault();
				}
			}
		};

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

		const handleGesture = (e: Event) => {
			e.preventDefault();
		};

		const handleWheel = (e: WheelEvent) => {
			if (e.ctrlKey || e.metaKey) {
				e.preventDefault();
			}
		};

		const handleKeyDown = (e: KeyboardEvent) => {
			if ((e.ctrlKey || e.metaKey) && ['+', '-', '=', '0'].includes(e.key)) {
				e.preventDefault();
			}
		};

		document.addEventListener('visibilitychange', handleVisibilityChange);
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
			clearTimeout(emojiPreloadTimer);
			unsubAuth();
			setForegroundNotificationHandler(null);
			if (bannerTimer) clearTimeout(bannerTimer);
			document.removeEventListener('visibilitychange', handleVisibilityChange);
			window.removeEventListener('contextmenu', handleContextMenu);
			window.removeEventListener('dragstart', handleDragStart);
			window.removeEventListener('touchstart', handleTouchStart);
			window.removeEventListener('touchmove', handleTouchMove);
			window.removeEventListener('gesturestart', handleGesture);
			window.removeEventListener('gesturechange', handleGesture);
			window.removeEventListener('gestureend', handleGesture);
			window.removeEventListener('wheel', handleWheel);
			window.removeEventListener('keydown', handleKeyDown);
			syncNativePartyRoom({ active: false });
		};
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<meta name="theme-color" content="#f8f5fb" />
</svelte:head>

{#if maintenanceMode}
	<div
		class="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#f8f5fb] px-6 text-center select-none dark:bg-[#17040d]"
	>
		<div
			class="flex w-full max-w-[380px] flex-col items-center gap-4 rounded-[28px] border border-pink-200/85 bg-white/95 p-7 shadow-[0_18px_50px_rgba(255,46,147,0.14)] dark:border-pink-300/20 dark:bg-[#230613]/95 dark:shadow-[0_22px_60px_rgba(0,0,0,0.75)]"
		>
			<div
				class="flex h-16 w-16 items-center justify-center rounded-3xl bg-[#ff2e93]/12 text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]"
			>
				<Wrench class="h-8 w-8" />
			</div>

			<div class="space-y-1.5">
				<h1 class="text-lg font-extrabold text-zinc-900 dark:text-white">
					Under Maintenance
				</h1>
				<p class="text-sm leading-relaxed text-zinc-600 dark:text-pink-200/75">
					{maintenanceMessage}
				</p>
			</div>

			<button
				type="button"
				disabled={checkingMaintenance}
				onclick={handleMaintenanceRetry}
				class="mt-2 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-5 text-sm font-extrabold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-60"
			>
				<RefreshCw class="h-4 w-4 {checkingMaintenance ? 'animate-spin' : ''}" />
				{checkingMaintenance ? 'Checking...' : 'Check Again'}
			</button>
		</div>
	</div>
{/if}

{#if showUpdatePopup}
	<div
		class="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 px-5 backdrop-blur-sm select-none"
	>
		<div
			class="flex w-full max-w-[360px] flex-col items-center gap-4 rounded-[26px] border border-pink-200/85 bg-white p-6 text-center shadow-[0_20px_55px_rgba(0,0,0,0.28)] dark:border-pink-300/20 dark:bg-[#230613]"
		>
			<div
				class="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ff2e93]/12 text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]"
			>
				<Download class="h-7 w-7" />
			</div>

			<div class="space-y-1">
				<h2 class="text-base font-extrabold text-zinc-900 dark:text-white">
					{updateState.force ? 'Update Required' : 'Update Available'}
				</h2>
				<p class="text-[11px] font-semibold text-[#ff2e93] dark:text-[#ff6bb5]">
					v{updateState.installedVersion} → v{updateState.targetVersion}
				</p>
				<p class="pt-1 text-xs leading-relaxed text-zinc-600 dark:text-pink-200/75">
					{updateState.message}
				</p>
			</div>

			<div class="flex w-full flex-col gap-2 pt-1">
				<button
					type="button"
					onclick={handleOpenUpdateUrl}
					class="h-11 w-full cursor-pointer rounded-2xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] text-sm font-extrabold text-white shadow-sm transition active:scale-[0.98]"
				>
					Update Now
				</button>

				{#if !updateState.force}
					<button
						type="button"
						onclick={handleDismissOptionalUpdate}
						class="h-10 w-full cursor-pointer rounded-2xl text-xs font-bold text-zinc-500 transition hover:bg-pink-50 dark:text-pink-200/65 dark:hover:bg-white/10"
					>
						Later
					</button>
				{/if}
			</div>
		</div>
	</div>
{/if}

{#if activeBanner && !maintenanceMode}
	<div
		class="fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-[max(0.65rem,env(safe-area-inset-top))] select-none"
	>
		<div
			class="flex w-full max-w-[460px] items-center gap-3 rounded-[22px] border border-pink-200/90 bg-white/95 p-3 shadow-[0_14px_36px_rgba(255,46,147,0.18)] backdrop-blur-2xl dark:border-pink-300/25 dark:bg-[#230613]/95 dark:shadow-[0_18px_45px_rgba(0,0,0,0.75)]"
		>
			<button
				type="button"
				onclick={handleBannerTap}
				class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
			>
				{#if activeBanner.imageUrl}
					<img
						src={activeBanner.imageUrl}
						alt=""
						class="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-[#ff2e93]/30"
					/>
				{:else}
					<div
						class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#ff2e93]/12 text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]"
					>
						<Bell class="h-5 w-5" />
					</div>
				{/if}

				<div class="min-w-0 flex-1">
					<p class="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
						{activeBanner.title}
					</p>
					<p class="truncate text-[11px] text-zinc-500 dark:text-pink-200/70">
						{activeBanner.body}
					</p>
				</div>
			</button>

			<button
				type="button"
				onclick={closeInAppBanner}
				aria-label="Close notification"
				class="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-zinc-400 transition hover:bg-pink-50 hover:text-zinc-700 dark:text-pink-200/50 dark:hover:bg-white/10 dark:hover:text-white"
			>
				<X class="h-4 w-4" />
			</button>
		</div>
	</div>
{/if}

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

<!-- Global Floating Draggable Party Room PiP -->
<PartyPipOverlay {currentPath} {isAuthOrLegalRoute} {maintenanceMode} />
