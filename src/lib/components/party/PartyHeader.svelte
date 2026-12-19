<script lang="ts">
	import type { PartyRoom } from '#lib/party';
	import { Loader2, Minimize2, Plus, UserRound, Users, X } from '@lucide/svelte';

	let {
		room,
		isOwner = false,
		ownerFollowLoaded = false,
		isFollowingOwner = false,
		isFollowingOwnerBusy = false,
		totalOnlineCount = 1,
		onOpenOwnerProfile,
		onQuickFollowOwner,
		onOpenMembers,
		onMinimize,
		onOpenExit
	}: {
		room: PartyRoom;
		isOwner?: boolean;
		ownerFollowLoaded?: boolean;
		isFollowingOwner?: boolean;
		isFollowingOwnerBusy?: boolean;
		totalOnlineCount?: number;
		onOpenOwnerProfile: () => void;
		onQuickFollowOwner: () => void;
		onOpenMembers: () => void;
		onMinimize: () => void;
		onOpenExit: () => void;
	} = $props();
</script>

<header
	class="relative z-20 mx-auto flex w-full max-w-[480px] shrink-0 items-center justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2"
>
	<!-- Owner Pill -->
	<div
		class="flex min-w-0 items-center gap-2 rounded-full border border-white/14 bg-black/40 py-1 pr-2 pl-1 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-xl"
	>
		<button
			type="button"
			onclick={onOpenOwnerProfile}
			class="flex min-w-0 items-center gap-2 text-left outline-none active:scale-[0.98]"
		>
			<div
				class="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-purple-300/60 bg-[#2a0c3d]"
			>
				{#if room.ownerAvatarUrl}
					<img
						src={room.ownerAvatarUrl}
						alt={room.ownerUsername}
						draggable="false"
						class="h-full w-full object-cover"
					/>
				{:else}
					<UserRound class="h-4 w-4 text-purple-200/75" />
				{/if}
			</div>

			<div class="min-w-0 pr-1">
				<p class="max-w-[120px] truncate text-xs leading-tight font-extrabold text-white">
					{room.ownerUsername}
				</p>
				<p class="font-mono text-[10px] leading-tight font-semibold text-purple-200/65">
					ID {room.ownerUserId}
				</p>
			</div>
		</button>

		{#if !isOwner && ownerFollowLoaded && !isFollowingOwner}
			<button
				type="button"
				disabled={isFollowingOwnerBusy}
				onclick={onQuickFollowOwner}
				aria-label="Follow host"
				class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#ff2e93] text-white shadow-[0_0_14px_rgba(236,72,153,0.55)] transition active:scale-90 disabled:opacity-60"
			>
				{#if isFollowingOwnerBusy}
					<Loader2 class="h-3.5 w-3.5 animate-spin" />
				{:else}
					<Plus class="h-4 w-4" strokeWidth={2.8} />
				{/if}
			</button>
		{/if}
	</div>

	<!-- Right Controls: Live Member Count + Minimize PiP + Exit/End (X) -->
	<div class="flex shrink-0 items-center gap-1.5">
		<button
			type="button"
			onclick={onOpenMembers}
			aria-label="View online members"
			class="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/14 bg-black/40 px-2.5 text-xs font-extrabold text-white shadow-sm backdrop-blur-xl transition active:scale-95"
		>
			<Users class="h-3.5 w-3.5 text-fuchsia-400" />
			<span class="tabular-nums">{totalOnlineCount}</span>
		</button>

		<button
			type="button"
			onclick={onMinimize}
			aria-label="Minimize to mini room"
			class="flex h-9 w-9 items-center justify-center rounded-full border border-white/14 bg-black/40 text-purple-100 shadow-sm backdrop-blur-xl transition active:scale-95"
		>
			<Minimize2 class="h-4 w-4" strokeWidth={2.2} />
		</button>

		<button
			type="button"
			onclick={onOpenExit}
			aria-label={isOwner ? 'End party room' : 'Leave party room'}
			class="flex h-9 w-9 items-center justify-center rounded-full border border-white/14 bg-black/40 text-white shadow-sm backdrop-blur-xl transition active:scale-95"
		>
			<X class="h-4 w-4" strokeWidth={2.4} />
		</button>
	</div>
</header>
