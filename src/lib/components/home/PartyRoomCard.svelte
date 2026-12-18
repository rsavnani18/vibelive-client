<script lang="ts">
	import { goto } from '$app/navigation';
	import { getGuestSeatedAvatars, type PartyRoom } from '#lib/party';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { UserRound, Users } from '@lucide/svelte';

	let { room }: { room: PartyRoom } = $props();

	const MAX_VISIBLE_GUESTS = 4;

	let thumbFailed = $state(false);
	let ownerAvatarFailed = $state(false);

	let guestAvatars = $derived(getGuestSeatedAvatars(room));
	let visibleGuests = $derived(guestAvatars.slice(0, MAX_VISIBLE_GUESTS));
	let extraGuests = $derived(Math.max(0, guestAvatars.length - MAX_VISIBLE_GUESTS));

	$effect(() => {
		void room.thumbnailUrl;
		thumbFailed = false;
	});

	$effect(() => {
		void room.ownerAvatarUrl;
		ownerAvatarFailed = false;
	});

	async function handleOpenRoom() {
		try {
			await Haptics.impact({ style: ImpactStyle.Light });
		} catch {
			// Browser fallback
		}
		await goto(`/party/${room.roomId}`);
	}
</script>

<button
	type="button"
	onclick={handleOpenRoom}
	aria-label={`Join ${room.ownerUsername}'s party room`}
	class="group relative aspect-square w-full overflow-hidden rounded-[22px] border border-pink-200/80 bg-white text-left shadow-[0_12px_28px_rgba(255,46,147,0.12)] transition-transform duration-200 outline-none focus-visible:ring-2 focus-visible:ring-[#ff2e93] active:scale-[0.97] dark:border-pink-300/18 dark:bg-[#230613] dark:shadow-[0_14px_34px_rgba(0,0,0,0.48)]"
>
	<!-- Full Thumbnail Preview -->
	{#if room.thumbnailUrl && !thumbFailed}
		<img
			src={room.thumbnailUrl}
			alt={room.ownerUsername}
			loading="lazy"
			draggable="false"
			onerror={() => (thumbFailed = true)}
			class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
		/>
	{:else}
		<div
			class="flex h-full w-full items-center justify-center bg-pink-100/80 dark:bg-[radial-gradient(circle_at_50%_30%,#6e1640_0%,#2b0616_70%,#15020a_100%)]"
		>
			<UserRound class="h-10 w-10 text-pink-400/70 dark:text-pink-200/35" />
		</div>
	{/if}

	<!-- Top & Bottom Readability Scrims -->
	<div
		class="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/55 via-black/18 to-transparent"
	></div>
	<div
		class="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/82 via-black/42 to-transparent"
	></div>

	<!-- Top Bar: Owner Avatar Left + Member Count Right -->
	<div class="absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-2">
		<div
			class="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/55 bg-black/45 shadow-sm backdrop-blur-sm"
		>
			{#if room.ownerAvatarUrl && !ownerAvatarFailed}
				<img
					src={room.ownerAvatarUrl}
					alt=""
					loading="lazy"
					draggable="false"
					onerror={() => (ownerAvatarFailed = true)}
					class="h-full w-full object-cover"
				/>
			{:else}
				<UserRound class="h-3.5 w-3.5 text-white/85" />
			{/if}
		</div>

		<div
			class="inline-flex items-center gap-1 rounded-full bg-black/52 px-2 py-0.5 text-[11px] font-bold text-white shadow-sm backdrop-blur-sm"
		>
			<Users class="h-3 w-3 text-white/90" />
			<span class="tabular-nums">{room.memberCount}</span>
		</div>
	</div>

	<!-- Bottom Overlay: Seated Guest Avatars + Owner Username -->
	<div class="absolute inset-x-2.5 bottom-2.5 flex flex-col gap-1.5">
		{#if visibleGuests.length > 0}
			<div class="flex items-center">
				<div class="flex items-center -space-x-2">
					{#each visibleGuests as guest (guest.uid)}
						<img
							src={guest.avatarUrl}
							alt=""
							loading="lazy"
							draggable="false"
							class="h-6 w-6 rounded-full border-[1.5px] border-white/90 bg-zinc-200 object-cover shadow-sm dark:bg-[#2d0717]"
						/>
					{/each}
				</div>

				{#if extraGuests > 0}
					<span
						class="-ml-1.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full border border-white/75 bg-black/72 px-1.5 text-[10px] font-bold text-white backdrop-blur-sm"
					>
						+{extraGuests}
					</span>
				{/if}
			</div>
		{/if}

		<p class="truncate text-[13px] leading-tight font-extrabold text-white drop-shadow-sm">
			{room.ownerUsername}
		</p>
	</div>
</button>
