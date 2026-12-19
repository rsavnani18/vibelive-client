<script lang="ts">
	import PartyRoomCard from '#lib/components/home/PartyRoomCard.svelte';
	import { db } from '#lib/firebase';
	import { sortPopularPartyRooms, type PartyRoom } from '#lib/party';
	import { RefreshCw, Users } from '@lucide/svelte';
	import { collection, onSnapshot } from 'firebase/firestore';

	interface BasicUser {
		uid?: string;
	}

	let {
		user = null,
		rooms = [],
		roomsLoading = true,
		roomsError = '',
		refreshNonce = 0,
		onRetryRooms
	}: {
		isActive?: boolean;
		user?: BasicUser | null;
		rooms?: PartyRoom[];
		roomsLoading?: boolean;
		roomsError?: string;
		refreshNonce?: number;
		onRetryRooms?: () => void;
	} = $props();

	let followingIds = $state<Set<string>>(new Set());
	let followingLoading = $state(true);
	let followingError = $state('');

	$effect(() => {
		void refreshNonce;
		const uid = user?.uid;
		if (!uid) {
			followingIds = new Set();
			followingLoading = false;
			followingError = '';
			return;
		}

		followingLoading = true;
		followingError = '';

		const unsub = onSnapshot(
			collection(db, 'users', uid, 'following'),
			(snap) => {
				const next = new Set<string>();
				for (const d of snap.docs) {
					next.add(d.id);
				}
				followingIds = next;
				followingLoading = false;
			},
			() => {
				followingError = 'Unable to load following list.';
				followingLoading = false;
			}
		);

		return () => unsub();
	});

	let followedRooms = $derived.by(() => {
		const filtered = rooms.filter((r) => followingIds.has(r.ownerUid));
		return sortPopularPartyRooms(filtered);
	});

	let isLoading = $derived(roomsLoading || followingLoading);
</script>

<div class="pb-16">
	{#if isLoading && followedRooms.length === 0}
		<div class="grid grid-cols-2 gap-3" aria-label="Loading following party rooms">
			{#each Array.from({ length: 4 }) as _, i (i)}
				<div
					class="relative aspect-square w-full animate-pulse overflow-hidden rounded-[22px] border border-pink-200/70 bg-white/95 shadow-sm dark:border-pink-300/12 dark:bg-[#230613]/90"
				>
					<div class="absolute top-2.5 left-2.5 h-7 w-7 rounded-full bg-pink-200/55 dark:bg-white/10"></div>
					<div class="absolute top-2.5 right-2.5 h-5 w-11 rounded-full bg-pink-200/55 dark:bg-white/10"></div>
					<div class="absolute inset-x-2.5 bottom-2.5 space-y-2">
						<div class="h-3.5 w-24 rounded-full bg-pink-200/65 dark:bg-white/14"></div>
					</div>
				</div>
			{/each}
		</div>
	{:else if (roomsError || followingError) && followedRooms.length === 0}
		<div
			class="flex flex-col items-center justify-center rounded-[26px] border border-rose-300/60 bg-white/95 px-6 py-12 text-center shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:border-rose-400/25 dark:bg-[#230613]/85"
		>
			<p class="text-xs font-medium text-rose-600 dark:text-rose-200">
				{followingError || roomsError}
			</p>
			{#if onRetryRooms}
				<button
					type="button"
					onclick={onRetryRooms}
					class="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] px-4 text-xs font-bold tracking-wider text-white uppercase active:scale-95"
				>
					<RefreshCw class="h-3.5 w-3.5" />
					Retry
				</button>
			{/if}
		</div>
	{:else if followedRooms.length === 0}
		<div
			class="flex flex-col items-center justify-center rounded-[26px] border border-pink-200/70 bg-white/95 px-6 py-14 text-center shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
		>
			<div
				class="flex h-14 w-14 items-center justify-center rounded-2xl border border-pink-200 bg-[#ff2e93]/10 text-[#ff2e93] dark:border-pink-400/25 dark:bg-gradient-to-br dark:from-[#ff2e93]/25 dark:to-[#d81b6f]/10 dark:text-[#ff4da6] dark:shadow-[0_0_24px_rgba(255,46,147,0.28)]"
			>
				<Users class="h-7 w-7" />
			</div>
			<h3 class="mt-4 text-base font-bold text-zinc-900 dark:text-white">No Following Live</h3>
			<p class="mt-1.5 max-w-[240px] text-xs leading-relaxed text-zinc-500 dark:text-pink-200/60">
				Active party rooms from people you follow will appear here.
			</p>
		</div>
	{:else}
		<div class="grid grid-cols-2 gap-3">
			{#each followedRooms as room (room.roomId)}
				<PartyRoomCard {room} />
			{/each}
		</div>
	{/if}
</div>
