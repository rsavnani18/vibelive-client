<script lang="ts">
	import { goto } from '$app/navigation';
	import { getUnreadMessagesCount } from '#lib/stores/unreadMessages.svelte';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import {
		ChevronRight,
		IdCard,
		Loader2,
		LogOut,
		MessageCircle,
		Settings
	} from '@lucide/svelte';

	let {
		unreadMessages = undefined,
		isLoggingOut = false,
		onLogoutClick
	}: {
		unreadMessages?: number;
		isLoggingOut?: boolean;
		onLogoutClick: () => void;
	} = $props();

	let effectiveUnread = $derived(
		typeof unreadMessages === 'number' && unreadMessages > 0
			? unreadMessages
			: getUnreadMessagesCount()
	);

	async function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		try {
			await Haptics.impact({ style });
		} catch {
			// Browser fallback
		}
	}

	async function navigate(href: string) {
		await tapHaptic(ImpactStyle.Light);
		await goto(href);
	}
</script>

<section class="space-y-2">
	<h3
		class="px-1.5 text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/50"
	>
		Account
	</h3>

	<div
		class="divide-y divide-pink-100 overflow-hidden rounded-[24px] border border-pink-200/70 bg-white/95 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:divide-pink-300/10 dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
	>
		<!-- Messages -> /messages -->
		<button
			type="button"
			onclick={() => navigate('/messages')}
			class="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
		>
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/12 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300"
				>
					<MessageCircle class="h-[18px] w-[18px]" />
				</span>
				<span class="text-sm font-semibold text-zinc-900 dark:text-white">
					Messages{#if effectiveUnread > 0}
						<span class="ml-1 font-bold text-[#ff2e93] dark:text-[#ff6bb5]">
							({effectiveUnread > 99 ? '99+' : effectiveUnread})
						</span>
					{/if}
				</span>
			</div>

			<div class="flex items-center gap-2">
				{#if effectiveUnread > 0}
					<span
						class="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ff2e93] px-1.5 text-[10px] font-bold text-white shadow-[0_0_8px_rgba(255,46,147,0.5)]"
					>
						{effectiveUnread > 99 ? '99+' : effectiveUnread}
					</span>
				{/if}
				<ChevronRight class="h-4 w-4 text-zinc-400 dark:text-pink-200/45" />
			</div>
		</button>

		<!-- My Profile -> /profile/my-profile -->
		<button
			type="button"
			onclick={() => navigate('/profile/my-profile')}
			class="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
		>
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300"
				>
					<IdCard class="h-[18px] w-[18px]" />
				</span>
				<span class="text-sm font-semibold text-zinc-900 dark:text-white">My Profile</span>
			</div>
			<ChevronRight class="h-4 w-4 text-zinc-400 dark:text-pink-200/45" />
		</button>

		<!-- Settings -> /profile/app-settings -->
		<button
			type="button"
			onclick={() => navigate('/profile/app-settings')}
			class="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
		>
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-500/12 text-zinc-600 dark:bg-pink-300/15 dark:text-pink-200"
				>
					<Settings class="h-[18px] w-[18px]" />
				</span>
				<span class="text-sm font-semibold text-zinc-900 dark:text-white">Settings</span>
			</div>
			<ChevronRight class="h-4 w-4 text-zinc-400 dark:text-pink-200/45" />
		</button>

		<!-- Logout -->
		<button
			type="button"
			disabled={isLoggingOut}
			onclick={() => {
				void tapHaptic(ImpactStyle.Medium);
				onLogoutClick();
			}}
			class="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-rose-50/80 active:scale-[0.99] disabled:opacity-50 dark:hover:bg-rose-500/10"
		>
			<div class="flex items-center gap-3">
				<span
					class="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300"
				>
					{#if isLoggingOut}
						<Loader2 class="h-[18px] w-[18px] animate-spin" />
					{:else}
						<LogOut class="h-[18px] w-[18px]" />
					{/if}
				</span>
				<span class="text-sm font-semibold text-rose-600 dark:text-rose-300">
					{isLoggingOut ? 'Logging out...' : 'Log Out'}
				</span>
			</div>
			<ChevronRight class="h-4 w-4 text-rose-400/70 dark:text-rose-300/50" />
		</button>
	</div>
</section>
