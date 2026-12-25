<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { getUnreadMessagesCount } from '#lib/stores/unreadMessages.svelte';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { Gamepad2, House, MessageCircle, UserRound } from '@lucide/svelte';
	import type { Component } from 'svelte';

	interface NavItem {
		id: 'home' | 'games' | 'messages' | 'profile';
		label: string;
		href: string;
		icon: Component<{ class?: string; strokeWidth?: number }>;
	}

	let { unreadMessages = undefined }: { unreadMessages?: number } = $props();

	let effectiveUnread = $derived(
		typeof unreadMessages === 'number' ? unreadMessages : getUnreadMessagesCount()
	);

	const LONG_PRESS_DURATION = 2000;

	const navItems: NavItem[] = [
		{ id: 'home', label: 'Home', href: '/home', icon: House },
		{ id: 'games', label: 'Games', href: '/games', icon: Gamepad2 },
		{ id: 'messages', label: 'Messages', href: '/messages', icon: MessageCircle },
		{ id: 'profile', label: 'Profile', href: '/profile', icon: UserRound }
	];

	let activeTooltip = $state<string | null>(null);
	let pressedId = $state<string | null>(null);

	let pressTimer: ReturnType<typeof setTimeout> | null = null;
	let hideTooltipTimer: ReturnType<typeof setTimeout> | null = null;
	let longPressTriggered = false;

	let currentPath = $derived(page.url.pathname.replace(/\/+$/, '') || '/');

	function isActive(href: string): boolean {
		return currentPath === href || currentPath.startsWith(`${href}/`);
	}

	async function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		try {
			await Haptics.impact({ style });
		} catch {
			// Ignore on desktop browsers
		}
	}

	function clearPressTimer() {
		if (pressTimer) {
			clearTimeout(pressTimer);
			pressTimer = null;
		}
	}

	function clearHideTimer() {
		if (hideTooltipTimer) {
			clearTimeout(hideTooltipTimer);
			hideTooltipTimer = null;
		}
	}

	function handlePointerDown(item: NavItem) {
		clearPressTimer();
		clearHideTimer();

		pressedId = item.id;
		longPressTriggered = false;

		pressTimer = setTimeout(() => {
			longPressTriggered = true;
			activeTooltip = item.id;
			void tapHaptic(ImpactStyle.Medium);
		}, LONG_PRESS_DURATION);
	}

	function handlePointerUp(item: NavItem) {
		clearPressTimer();
		pressedId = null;

		if (longPressTriggered) {
			clearHideTimer();
			hideTooltipTimer = setTimeout(() => {
				activeTooltip = null;
			}, 1200);
			return;
		}

		activeTooltip = null;
		void navigateTo(item);
	}

	function handlePointerCancel() {
		clearPressTimer();
		pressedId = null;

		if (activeTooltip) {
			clearHideTimer();
			hideTooltipTimer = setTimeout(() => {
				activeTooltip = null;
			}, 900);
		}
	}

	async function navigateTo(item: NavItem) {
		void tapHaptic(ImpactStyle.Light);
		if (isActive(item.href)) return;
		await goto(item.href);
	}

	$effect(() => {
		return () => {
			clearPressTimer();
			clearHideTimer();
		};
	});
</script>

<nav
	aria-label="Primary Navigation"
	class="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] select-none"
>
	<div
		class="pointer-events-auto relative grid w-full max-w-[400px] grid-cols-4 items-center rounded-[26px] border border-pink-200/80 bg-white/95 px-2 py-2 shadow-[0_14px_38px_rgba(255,46,147,0.14)] backdrop-blur-2xl dark:border-pink-300/20 dark:bg-[#220512]/90 dark:shadow-[0_18px_45px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.12)]"
	>
		{#each navItems as item (item.id)}
			{@const active = isActive(item.href)}
			{@const Icon = item.icon}
			{@const showingTooltip = activeTooltip === item.id}
			{@const isPressed = pressedId === item.id}

			<div class="relative flex flex-col items-center justify-center">
				{#if showingTooltip}
					<div
						role="tooltip"
						class="animate-in fade-in zoom-in-95 pointer-events-none absolute -top-12 left-1/2 z-50 -translate-x-1/2 duration-150"
					>
						<div
							class="relative rounded-full border border-pink-200/90 bg-white px-3 py-1 text-[11px] font-semibold tracking-wider whitespace-nowrap text-zinc-900 shadow-[0_8px_24px_rgba(255,46,147,0.16)] backdrop-blur-xl dark:border-pink-400/35 dark:bg-[#360a1e]/95 dark:text-white dark:shadow-[0_8px_24px_rgba(0,0,0,0.65)]"
						>
							{item.label}
							<span
								class="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 border-r border-b border-pink-200/90 bg-white dark:border-pink-400/35 dark:bg-[#360a1e]"
							></span>
						</div>
					</div>
				{/if}

				<button
					type="button"
					aria-label={item.label}
					aria-current={active ? 'page' : undefined}
					onpointerdown={() => handlePointerDown(item)}
					onpointerup={() => handlePointerUp(item)}
					onpointercancel={handlePointerCancel}
					onpointerleave={handlePointerCancel}
					oncontextmenu={(e) => e.preventDefault()}
					onkeydown={(e) => {
						if (e.key === 'Enter' || e.key === ' ') {
							e.preventDefault();
							void navigateTo(item);
						}
					}}
					class="relative flex h-12 w-14 touch-manipulation flex-col items-center justify-center rounded-2xl transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-[#ff2e93]/50 {isPressed
						? 'scale-90'
						: 'scale-100'} {active
						? 'bg-gradient-to-b from-[#ff2e93]/16 to-[#d81b6f]/6 text-[#e31b7d] dark:from-[#ff2e93]/25 dark:to-[#d81b6f]/10 dark:text-[#ff4da6] dark:shadow-[inset_0_1px_0_rgba(255,122,195,0.28)]'
						: 'text-zinc-400 hover:text-zinc-700 dark:text-pink-200/55 dark:hover:text-pink-100/90'}"
				>
					<div class="relative">
						<Icon
							class="h-[22px] w-[22px] transition-transform duration-200 {active
								? 'scale-105 dark:drop-shadow-[0_0_10px_rgba(255,46,147,0.65)]'
								: ''}"
							strokeWidth={active ? 2.4 : 1.9}
						/>

						{#if item.id === 'messages' && effectiveUnread > 0}
							<span
								class="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full border border-white bg-[#ff2e93] px-1 text-[9px] font-bold text-white shadow-[0_0_8px_#ff2e93] dark:border-[#220512]"
							>
								{effectiveUnread > 99 ? '99+' : effectiveUnread}
							</span>
						{/if}
					</div>

					<span
						class="mt-1 h-1 rounded-full transition-all duration-200 {active
							? 'w-4 bg-gradient-to-r from-[#ff2e93] to-[#ff85c8] opacity-100 shadow-[0_0_8px_#ff2e93]'
							: 'w-1 bg-transparent opacity-0'}"
					></span>
				</button>
			</div>
		{/each}
	</div>
</nav>
