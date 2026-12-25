<script lang="ts">
	import { goto } from '$app/navigation';
	import { apiFetch } from '#lib/apiConfig';
	import carRaceIcon from '#lib/assets/games/car-race.png';
	import { auth } from '#lib/firebase';
	import AvatarFrame from '#lib/components/profile/AvatarFrame.svelte';
	import CharmLevelBadge from '#lib/components/profile/CharmLevelBadge.svelte';
	import RichLevelBadge from '#lib/components/profile/RichLevelBadge.svelte';
	import * as AlertDialog from '#lib/components/ui/alert-dialog';
	import { Button } from '#lib/components/ui/button';
	import { ScrollArea } from '#lib/components/ui/scroll-area';
	import * as Sheet from '#lib/components/ui/sheet';
	import type { BackendBadgeStyle } from '#lib/stores/levelBadges.svelte';
	import type {
		PartyMiniTarget,
		PartyPresenceState,
		PartyRoom,
		PartySeatState
	} from '#lib/party';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import {
		AtSign,
		Check,
		Copy,
		Crown,
		Flag,
		Gift,
		Loader2,
		Lock,
		Mars,
		MessageCircle,
		Mic,
		MicOff,
		Power,
		UserMinus,
		UserPlus,
		UserRound,
		Users,
		Venus,
		X
	} from '@lucide/svelte';

	interface LoadedMiniProfile {
		uid: string;
		userId: string;
		username: string;
		avatarUrl: string;
		gender: string;
		country: string;
		bio: string;
		richLevel: number;
		charmLevel: number;
		richBadge?: BackendBadgeStyle;
		charmBadge?: BackendBadgeStyle;
		frameId: string;
		isFollowing: boolean;
		isFriend: boolean;
	}

	let {
		room,
		myUid = '',
		isOwner = false,
		members = [],
		seats = [],
		mySeat = null,
		carRaceEnabled = false,
		isYouTubeActive = false,
		showMembers = $bindable(false),
		showExitConfirm = $bindable(false),
		showMenu = $bindable(false),
		showSelfSeat = $bindable(false),
		miniTarget = $bindable<PartyMiniTarget | null>(null),
		isExiting = false,
		ownerFollowState = false,
		onConfirmExit,
		onSelectMember,
		onMention,
		onOpenGiftForUser,
		onOpenCarRace,
		onOpenYouTube,
		onToggleSelfMic,
		onLeaveSelfSeat,
		onOwnerMuteGuest,
		onOwnerKickGuest,
		onOwnerFollowChanged,
		onToast
	}: {
		room: PartyRoom;
		myUid?: string;
		isOwner?: boolean;
		members?: PartyPresenceState[];
		seats?: PartySeatState[];
		speakerMuted?: boolean;
		mySeat?: PartySeatState | null;
		carRaceEnabled?: boolean;
		isYouTubeActive?: boolean;
		showMembers?: boolean;
		showExitConfirm?: boolean;
		showMenu?: boolean;
		showSelfSeat?: boolean;
		miniTarget?: PartyMiniTarget | null;
		isExiting?: boolean;
		ownerFollowState?: boolean;
		onConfirmExit: () => void;
		onSelectMember: (m: PartyPresenceState) => void;
		onMention: (username: string) => void;
		onOpenGiftForUser: (uid: string) => void;
		onOpenCarRace: () => void;
		onOpenYouTube?: () => void;
		onToggleSpeaker?: () => void;
		onToggleSelfMic: () => void;
		onLeaveSelfSeat: () => void;
		onOwnerMuteGuest: (seatNumber: number, mute: boolean) => void;
		onOwnerKickGuest: (seatNumber: number, lockAfter: boolean) => void;
		onOwnerToggleLockSeat?: (seatNumber: number, locked: boolean) => void;
		onOwnerMuteAllGuests?: () => void;
		onOwnerLockAllEmpty?: (lock: boolean) => void;
		onRefreshRoom?: () => void;
		onOwnerFollowChanged: (following: boolean) => void;
		onToast: (msg: string) => void;
	} = $props();

	let loadedProfile = $state<LoadedMiniProfile | null>(null);
	let miniLoading = $state(false);
	let isFollowingAction = $state(false);
	let isReporting = $state(false);
	let copiedMiniId = $state(false);

	let ownerPresence = $derived(
		members.find((m) => m.uid === room.ownerUid) ?? {
			uid: room.ownerUid,
			userId: room.ownerUserId,
			username: room.ownerUsername,
			avatarUrl: room.ownerAvatarUrl,
			gender: room.ownerGender,
			richLevel: room.ownerRichLevel,
			charmLevel: room.ownerCharmLevel,
			role: 'owner' as const,
			onlineAt: 0
		}
	);
	let sortedMembers = $derived.by(() => {
		const others = members.filter((m) => m.uid !== room.ownerUid);
		const speakers = others.filter((m) => m.role === 'speaker');
		const audience = others.filter((m) => m.role !== 'speaker');
		speakers.sort((a, b) => a.username.localeCompare(b.username));
		audience.sort((a, b) => a.onlineAt - b.onlineAt);
		return [ownerPresence, ...speakers, ...audience];
	});

	let activeSeatForMini = $derived.by(() => {
		if (!miniTarget) return null;
		return seats.find((s) => s.uid === miniTarget?.uid) ?? null;
	});

	let miniDisplay = $derived.by(() => {
		if (!miniTarget) return null;
		const lp = loadedProfile && loadedProfile.uid === miniTarget.uid ? loadedProfile : null;
		return {
			uid: miniTarget.uid,
			userId: lp?.userId || miniTarget.userId,
			username: lp?.username || miniTarget.username || 'User',
			avatarUrl: lp?.avatarUrl || miniTarget.avatarUrl,
			gender: (lp?.gender || miniTarget.gender || '').toLowerCase(),
			country: lp?.country || '',
			bio: lp?.bio || '',
			richLevel: lp ? lp.richLevel : miniTarget.richLevel,
			charmLevel: lp ? lp.charmLevel : miniTarget.charmLevel,
			richBadge: lp?.richBadge ?? null,
			charmBadge: lp?.charmBadge ?? null,
			frameId: lp?.frameId || '',
			isFollowing: lp ? lp.isFollowing : miniTarget.uid === room.ownerUid ? ownerFollowState : false,
			isOwner: miniTarget.uid === room.ownerUid
		};
	});

	function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {});
	}

	$effect(() => {
		const target = miniTarget;
		if (!target) {
			loadedProfile = null;
			miniLoading = false;
			copiedMiniId = false;
			return;
		}
		if (target.uid === myUid || !target.userId) {
			loadedProfile = null;
			miniLoading = false;
			return;
		}

		let cancelled = false;
		miniLoading = true;
		loadedProfile = null;

		(async () => {
			try {
				const currentUser = auth.currentUser;
				if (!currentUser) return;
				const idToken = await currentUser.getIdToken();
				const res = await apiFetch(
					`/users/profile/${encodeURIComponent(target.userId)}`,
					{
						headers: { Authorization: `Bearer ${idToken}` }
					}
				);
				const data = await res.json().catch(() => ({}));
				if (cancelled || !res.ok || !data?.profile) return;
				loadedProfile = data.profile as LoadedMiniProfile;
				if (target.uid === room.ownerUid) {
					onOwnerFollowChanged(Boolean(data.profile.isFollowing));
				}
			} catch {
				// Keep RTDB snapshot data silently
			} finally {
				if (!cancelled) miniLoading = false;
			}
		})();

		return () => {
			cancelled = true;
		};
	});

	async function handleCopyId(id: string) {
		if (!id) return;
		tapHaptic(ImpactStyle.Light);
		try {
			await navigator.clipboard.writeText(id);
			copiedMiniId = true;
			onToast(`ID ${id} copied`);
			setTimeout(() => {
				copiedMiniId = false;
			}, 1600);
		} catch {
			onToast('Could not copy ID');
		}
	}

	async function handleToggleFollowMini() {
		if (!miniDisplay || isFollowingAction || miniDisplay.uid === myUid) return;
		const currentUser = auth.currentUser;
		if (!currentUser) return;

		const nextFollow = !miniDisplay.isFollowing;
		isFollowingAction = true;
		tapHaptic(ImpactStyle.Light);

		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch(`/users/${encodeURIComponent(miniDisplay.uid)}/follow`, {
				method: nextFollow ? 'POST' : 'DELETE',
				headers: { Authorization: `Bearer ${idToken}` }
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Unable to update follow status.');
			}

			const nowFollowing = Boolean(data.isFollowing);
			if (loadedProfile && loadedProfile.uid === miniDisplay.uid) {
				loadedProfile = { ...loadedProfile, isFollowing: nowFollowing };
			}
			if (miniDisplay.uid === room.ownerUid) {
				onOwnerFollowChanged(nowFollowing);
			}
			notifyHaptic(NotificationType.Success);
			onToast(nowFollowing ? `Followed ${miniDisplay.username}` : 'Unfollowed');
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			onToast(err instanceof Error ? err.message : 'Action failed.');
		} finally {
			isFollowingAction = false;
		}
	}

	async function handleReportMini() {
		if (!miniDisplay || isReporting || miniDisplay.uid === myUid) return;
		const currentUser = auth.currentUser;
		if (!currentUser) return;

		isReporting = true;
		tapHaptic(ImpactStyle.Medium);

		try {
			const idToken = await currentUser.getIdToken();
			const res = await apiFetch(`/users/${encodeURIComponent(miniDisplay.uid)}/report`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({ reason: 'spam' })
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Report failed.');
			}
			notifyHaptic(NotificationType.Success);
			onToast(data.message || 'Report submitted.');
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			onToast(err instanceof Error ? err.message : 'Report failed.');
		} finally {
			isReporting = false;
		}
	}
</script>

<!-- 1. EXIT / END ROOM CONFIRM (shadcn AlertDialog) -->
<AlertDialog.Root bind:open={showExitConfirm}>
	<AlertDialog.Content
		size="sm"
		class="max-w-[330px] rounded-[26px] border border-purple-300/25 !bg-[#1a0726] p-6 text-center !text-white ring-0 select-none"
	>
		<AlertDialog.Header class="items-center text-center">
			<div
				class="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300"
			>
				<Power class="h-6 w-6" />
			</div>
			<AlertDialog.Title class="mt-2 text-base font-extrabold text-white">
				{isOwner ? 'End Party Room?' : 'Leave Party Room?'}
			</AlertDialog.Title>
			<AlertDialog.Description class="text-xs leading-relaxed text-purple-200/70">
				{isOwner
					? 'Your live room will close immediately for everyone.'
					: 'You will leave the room and clear this chat session.'}
			</AlertDialog.Description>
		</AlertDialog.Header>

		<AlertDialog.Footer class="mt-4 grid grid-cols-2 gap-2.5 sm:space-x-0">
			<AlertDialog.Cancel
				disabled={isExiting}
				class="m-0 h-11 rounded-2xl border border-white/15 !bg-white/10 text-xs font-bold !text-white hover:!bg-white/15"
			>
				Cancel
			</AlertDialog.Cancel>

			<Button
				type="button"
				disabled={isExiting}
				onclick={onConfirmExit}
				class="h-11 rounded-2xl bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#ff2e93] text-xs font-extrabold text-white shadow-md hover:brightness-110"
			>
				{#if isExiting}
					<Loader2 class="mr-1.5 h-4 w-4 animate-spin" />
				{/if}
				<span>{isOwner ? 'End Room' : 'Leave'}</span>
			</Button>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>

<!-- 2. MEMBERS ONLINE BOTTOM SHEET (shadcn Sheet) -->
<Sheet.Root bind:open={showMembers}>
	<Sheet.Content
		side="bottom"
		showCloseButton={false}
		class="mx-auto flex max-h-[72dvh] w-full max-w-[480px] flex-col gap-0 rounded-t-[28px] border-t border-purple-300/25 !bg-[#180724] p-0 !text-white select-none"
	>
		<Sheet.Header class="items-center px-5 pt-2.5 pb-2">
			<span class="h-1 w-10 rounded-full bg-white/25"></span>
			<div class="mt-2.5 flex w-full items-center justify-between">
				<div class="flex items-center gap-2">
					<Users class="h-4 w-4 text-fuchsia-400" />
					<Sheet.Title class="text-sm font-extrabold text-white">
						{sortedMembers.length} - Members Online
					</Sheet.Title>
				</div>
				<button
					type="button"
					onclick={() => (showMembers = false)}
					aria-label="Close"
					class="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-purple-200"
				>
					<X class="h-4 w-4" />
				</button>
			</div>
		</Sheet.Header>

		<ScrollArea class="max-h-[58dvh] flex-1 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
			<div class="space-y-2 pt-1 pb-2">
				{#each sortedMembers as member (member.uid)}
					{@const isRowOwner = member.uid === room.ownerUid}
					{@const displayLvl = member.gender === 'female' ? member.charmLevel : member.richLevel}
					<button
						type="button"
						onclick={() => {
							showMembers = false;
							onSelectMember(member);
						}}
						class="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-2.5 text-left transition active:scale-[0.98]"
					>
						<div
							class="relative h-11 w-11 shrink-0 overflow-hidden rounded-full border-2 {isRowOwner
								? 'border-amber-400'
								: 'border-purple-300/35'} bg-[#2b0c3e]"
						>
							{#if member.avatarUrl}
								<img
									src={member.avatarUrl}
									alt=""
									draggable="false"
									class="h-full w-full object-cover"
								/>
							{:else}
								<div class="flex h-full w-full items-center justify-center">
									<UserRound class="h-5 w-5 text-purple-300/75" />
								</div>
							{/if}
						</div>

						<div class="min-w-0 flex-1">
							<div class="flex items-center gap-1.5">
								<p class="truncate text-sm font-extrabold text-white">{member.username}</p>
								{#if isRowOwner}
									<span
										class="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-[#2a0a18]"
									>
										<Crown class="h-2.5 w-2.5" />
										Owner
									</span>
								{/if}
							</div>

							<div class="mt-0.5 flex items-center gap-2">
								<span class="font-mono text-[11px] font-semibold text-purple-200/65">
									ID {member.userId}
								</span>
								<span
									class="rounded-full px-1.5 py-[1px] text-[9px] font-bold text-white {member.gender === 'female'
										? 'bg-pink-500'
										: 'bg-purple-500'}"
								>
									Lv.{displayLvl}
								</span>
							</div>
						</div>
					</button>
				{/each}
			</div>
		</ScrollArea>
	</Sheet.Content>
</Sheet.Root>

<!-- 3. MINI PROFILE BOTTOM SHEET (shadcn Sheet) -->
<Sheet.Root
	open={Boolean(miniDisplay)}
	onOpenChange={(open) => {
		if (!open) miniTarget = null;
	}}
>
	<Sheet.Content
		side="bottom"
		showCloseButton={false}
		class="mx-auto w-full max-w-[480px] gap-0 overflow-visible rounded-t-[30px] border-t border-purple-300/25 !bg-[#1a0726] px-5 pt-11 pb-[max(1.25rem,env(safe-area-inset-bottom))] !text-white select-none"
	>
		{#if miniDisplay}
			<Sheet.Title class="sr-only">{miniDisplay.username}</Sheet.Title>

			<!-- Floating Avatar Overlapping Top Edge -->
			<div class="absolute -top-9 left-1/2 -translate-x-1/2">
				<AvatarFrame
					avatarUrl={miniDisplay.avatarUrl}
					username={miniDisplay.username}
					size="lg"
					frameId={miniDisplay.frameId}
				/>
			</div>

			{#if miniDisplay.uid !== myUid}
				<button
					type="button"
					disabled={isReporting}
					onclick={handleReportMini}
					aria-label="Report user"
					class="absolute top-3.5 left-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-purple-200/80 transition active:scale-95"
				>
					<Flag class="h-4 w-4" />
				</button>

				<button
					type="button"
					onclick={() => {
						const name = miniDisplay.username;
						miniTarget = null;
						onMention(name);
					}}
					aria-label="Mention in chat"
					class="absolute top-3.5 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-fuchsia-500/20 text-fuchsia-300 transition active:scale-95"
				>
					<AtSign class="h-4 w-4" />
				</button>
			{:else}
				<button
					type="button"
					onclick={() => (miniTarget = null)}
					aria-label="Close"
					class="absolute top-3.5 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-purple-200"
				>
					<X class="h-4 w-4" />
				</button>
			{/if}

			<div class="mt-2 flex items-center justify-center gap-2">
				<h3 class="truncate text-lg font-black text-white">{miniDisplay.username}</h3>
				{#if miniDisplay.gender === 'female'}
					<Venus class="h-4 w-4 shrink-0 text-pink-400" />
				{:else if miniDisplay.gender === 'male'}
					<Mars class="h-4 w-4 shrink-0 text-sky-400" />
				{/if}
				{#if miniDisplay.uid !== myUid}
					<button
						type="button"
						disabled={isFollowingAction}
						onclick={handleToggleFollowMini}
						aria-label={miniDisplay.isFollowing ? 'Unfollow' : 'Follow'}
						class="inline-flex h-7 w-7 items-center justify-center rounded-full text-white shadow-sm transition active:scale-95 disabled:opacity-60 {miniDisplay.isFollowing
							? 'bg-emerald-500'
							: 'bg-gradient-to-r from-[#a855f7] to-[#ff2e93]'}"
					>
						{#if miniDisplay.isFollowing}
							<Check class="h-3.5 w-3.5" />
						{:else}
							<UserPlus class="h-3.5 w-3.5" />
						{/if}
					</button>
				{/if}
			</div>

			<div class="mt-2.5 flex flex-wrap items-center justify-center gap-2">
				{#if miniDisplay.isOwner}
					<span
						class="rounded-full bg-fuchsia-500/25 px-2.5 py-0.5 text-[11px] font-bold text-fuchsia-200"
					>
						Owner
					</span>
				{/if}
				{#if miniDisplay.country}
					<span
						class="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-purple-100/85"
					>
						{miniDisplay.country}
					</span>
				{/if}
				<button
					type="button"
					onclick={() => handleCopyId(miniDisplay.userId)}
					class="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[11px] font-bold text-purple-100 active:scale-95"
				>
					<span>ID {miniDisplay.userId}</span>
					{#if copiedMiniId}
						<Check class="h-3 w-3 text-emerald-400" />
					{:else}
						<Copy class="h-3 w-3 opacity-75" />
					{/if}
				</button>
			</div>

			{#if miniLoading}
				<p class="mt-2 text-center text-[11px] text-purple-200/50">Loading profile...</p>
			{:else if miniDisplay.bio}
				<p class="mt-2.5 line-clamp-2 text-center text-xs text-purple-200/75">
					{miniDisplay.bio}
				</p>
			{/if}

			<div class="mt-4 grid grid-cols-2 gap-2.5">
				<RichLevelBadge level={miniDisplay.richLevel} badgeStyle={miniDisplay.richBadge} />
				<CharmLevelBadge level={miniDisplay.charmLevel} badgeStyle={miniDisplay.charmBadge} />
			</div>

			{#if isOwner && activeSeatForMini && activeSeatForMini.seatNumber >= 2}
				<div class="mt-3.5 grid grid-cols-3 gap-2">
					<button
						type="button"
						onclick={() => {
							const nextMute = !activeSeatForMini.mutedByOwner;
							const num = activeSeatForMini.seatNumber;
							miniTarget = null;
							onOwnerMuteGuest(num, nextMute);
						}}
						class="inline-flex h-10 items-center justify-center gap-1 rounded-xl border border-amber-400/35 bg-amber-500/15 text-[11px] font-bold text-amber-300 active:scale-95"
					>
						{#if activeSeatForMini.mutedByOwner}
							<Mic class="h-3.5 w-3.5" />
							<span>Unmute</span>
						{:else}
							<MicOff class="h-3.5 w-3.5" />
							<span>Mute</span>
						{/if}
					</button>

					<button
						type="button"
						onclick={() => {
							const num = activeSeatForMini.seatNumber;
							miniTarget = null;
							onOwnerKickGuest(num, false);
						}}
						class="inline-flex h-10 items-center justify-center gap-1 rounded-xl border border-rose-400/35 bg-rose-500/15 text-[11px] font-bold text-rose-300 active:scale-95"
					>
						<UserMinus class="h-3.5 w-3.5" />
						<span>Remove</span>
					</button>

					<button
						type="button"
						onclick={() => {
							const num = activeSeatForMini.seatNumber;
							miniTarget = null;
							onOwnerKickGuest(num, true);
						}}
						class="inline-flex h-10 items-center justify-center gap-1 rounded-xl border border-purple-400/35 bg-purple-500/20 text-[11px] font-bold text-purple-200 active:scale-95"
					>
						<Lock class="h-3.5 w-3.5" />
						<span>Lock</span>
					</button>
				</div>
			{/if}

			{#if miniDisplay.uid !== myUid && activeSeatForMini}
				<Button
					type="button"
					onclick={() => {
						const targetUid = miniDisplay.uid;
						miniTarget = null;
						onOpenGiftForUser(targetUid);
					}}
					class="mt-3.5 h-11 w-full rounded-2xl bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#ff2e93] text-xs font-extrabold text-white shadow-[0_6px_18px_rgba(255,46,147,0.35)] hover:brightness-110"
				>
					<Gift class="mr-1.5 h-4 w-4" />
					<span>Send Gift</span>
				</Button>
			{/if}

			<div
				class="grid grid-cols-2 gap-2.5 {miniDisplay.uid !== myUid && activeSeatForMini
					? 'mt-2.5'
					: 'mt-3.5'}"
			>
				<Button
					type="button"
					variant="outline"
					onclick={() => {
						const targetId = miniDisplay.userId;
						const self = miniDisplay.uid === myUid;
						miniTarget = null;
						void goto(self ? '/profile/my-profile' : `/u/${encodeURIComponent(targetId)}`);
					}}
					class="h-11 rounded-2xl border-white/15 !bg-white/10 text-xs font-extrabold !text-white hover:!bg-white/15"
				>
					<UserRound class="mr-1.5 h-4 w-4" />
					<span>{miniDisplay.uid === myUid ? 'My Profile' : 'View Profile'}</span>
				</Button>

				{#if miniDisplay.uid !== myUid}
					<Button
						type="button"
						variant={activeSeatForMini ? 'outline' : 'default'}
						onclick={() => {
							const targetId = miniDisplay.userId;
							miniTarget = null;
							void goto(`/messages?to=${encodeURIComponent(targetId)}`);
						}}
						class={activeSeatForMini
							? 'h-11 rounded-2xl border-fuchsia-400/35 !bg-fuchsia-500/18 text-xs font-extrabold !text-fuchsia-200 hover:!bg-fuchsia-500/25'
							: 'h-11 rounded-2xl bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#ff2e93] text-xs font-extrabold text-white shadow-md hover:brightness-110'}
					>
						<MessageCircle class="mr-1.5 h-4 w-4" />
						<span>Message</span>
					</Button>
				{:else if mySeat}
					<Button
						type="button"
						onclick={() => {
							miniTarget = null;
							onToggleSelfMic();
						}}
						class="h-11 rounded-2xl bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#ff2e93] text-xs font-extrabold text-white shadow-md hover:brightness-110"
					>
						{#if mySeat.muted}
							<Mic class="mr-1.5 h-4 w-4" />
							<span>Unmute Mic</span>
						{:else}
							<MicOff class="mr-1.5 h-4 w-4" />
							<span>Mute Mic</span>
						{/if}
					</Button>
				{/if}
			</div>
		{/if}
	</Sheet.Content>
</Sheet.Root>

<!-- 4. SELF SEAT SHEET (Guest) -->
<Sheet.Root bind:open={showSelfSeat}>
	<Sheet.Content
		side="bottom"
		showCloseButton={false}
		class="mx-auto w-full max-w-[480px] gap-2.5 rounded-t-[28px] border-t border-purple-300/25 !bg-[#180724] px-5 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] !text-white select-none"
	>
		{#if mySeat}
			<div class="mx-auto h-1 w-10 rounded-full bg-white/25"></div>
			<Sheet.Title class="text-center text-xs font-bold text-purple-200/75">
				Seat {mySeat.seatNumber}
			</Sheet.Title>

			<Button
				type="button"
				variant="outline"
				onclick={() => {
					showSelfSeat = false;
					onToggleSelfMic();
				}}
				class="h-12 w-full rounded-2xl border-white/15 !bg-white/10 text-sm font-bold !text-white hover:!bg-white/15"
			>
				{#if mySeat.muted || mySeat.mutedByOwner}
					<Mic class="mr-2 h-4 w-4 text-fuchsia-400" />
					<span>{mySeat.mutedByOwner ? 'Muted by Host' : 'Unmute Mic'}</span>
				{:else}
					<MicOff class="mr-2 h-4 w-4 text-rose-400" />
					<span>Mute Mic</span>
				{/if}
			</Button>

			{#if !isOwner}
				<Button
					type="button"
					variant="ghost"
					onclick={() => {
						showSelfSeat = false;
						onLeaveSelfSeat();
					}}
					class="h-12 w-full rounded-2xl !bg-rose-500/18 text-sm font-bold !text-rose-300 hover:!bg-rose-500/25"
				>
					<UserMinus class="mr-2 h-4 w-4" />
					<span>Leave Seat</span>
				</Button>
			{/if}
		{/if}
	</Sheet.Content>
</Sheet.Root>

<!-- 5. ROOM MENU BOTTOM SHEET (Separated Games, Streaming & Controls Sections) -->
<Sheet.Root bind:open={showMenu}>
	<Sheet.Content
		side="bottom"
		showCloseButton={false}
		class="mx-auto w-full max-w-[480px] gap-4 rounded-t-[28px] border-t border-purple-300/25 !bg-[#180724] px-5 pt-3.5 pb-[max(1.35rem,env(safe-area-inset-bottom))] !text-white select-none"
	>
		<div class="mx-auto h-1 w-10 rounded-full bg-white/25"></div>
		<Sheet.Title class="sr-only">Room Menu</Sheet.Title>

		{#if carRaceEnabled}
			<!-- Games Section -->
			<div class="space-y-2.5">
				<p class="px-0.5 text-[11px] font-extrabold tracking-[0.14em] text-purple-200/65 uppercase">
					Games
				</p>
				<div class="grid grid-cols-3 gap-2.5">
					<button
						type="button"
						onclick={() => {
							tapHaptic(ImpactStyle.Light);
							showMenu = false;
							onOpenCarRace();
						}}
						class="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-amber-300/35 bg-gradient-to-b from-fuchsia-500/25 to-purple-700/25 py-3 text-[11px] font-extrabold text-amber-200 shadow-sm active:scale-95"
					>
						<img
							src={carRaceIcon}
							alt="Vibe Race"
							draggable="false"
							class="h-7 w-7 object-contain drop-shadow"
						/>
						<span>Vibe Race</span>
					</button>
				</div>
			</div>
		{/if}

		{#if isOwner && onOpenYouTube}
			<!-- Streaming Section (Owner Only) -->
			<div class="space-y-2.5">
				<p class="px-0.5 text-[11px] font-extrabold tracking-[0.14em] text-purple-200/65 uppercase">
					Streaming
				</p>
				<div class="grid grid-cols-3 gap-2.5">
					<button
						type="button"
						onclick={() => {
							tapHaptic(ImpactStyle.Light);
							showMenu = false;
							onOpenYouTube?.();
						}}
						class="relative flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border {isYouTubeActive
							? 'border-red-400/60 bg-gradient-to-b from-red-500/28 to-purple-800/35 shadow-[0_0_16px_rgba(239,68,68,0.28)]'
							: 'border-fuchsia-400/45 bg-gradient-to-b from-fuchsia-500/20 to-purple-800/30'} py-3 text-[11px] font-extrabold text-white shadow-sm active:scale-95"
					>
						{#if isYouTubeActive}
							<span
								class="absolute -top-1.5 right-1.5 rounded-full bg-red-600 px-1.5 py-[1px] text-[8px] font-black tracking-wider text-white uppercase shadow"
							>
								Live
							</span>
						{/if}

						<!-- Official YouTube Icon -->
						<svg viewBox="0 0 28 20" class="h-7 w-9 drop-shadow" aria-hidden="true">
							<path
								d="M27.4 3.1a3.5 3.5 0 0 0-2.5-2.5C22.7 0 14 0 14 0S5.3 0 3.1.6A3.5 3.5 0 0 0 .6 3.1C0 5.3 0 10 0 10s0 4.7.6 6.9a3.5 3.5 0 0 0 2.5 2.5C5.3 20 14 20 14 20s8.7 0 10.9-.6a3.5 3.5 0 0 0 2.5-2.5C28 14.7 28 10 28 10s0-4.7-.6-6.9Z"
								fill="#FF0000"
							/>
							<path d="M11.2 14.3 18.5 10l-7.3-4.3v8.6Z" fill="#FFFFFF" />
						</svg>
						<span>YouTube</span>
					</button>
				</div>
			</div>
		{/if}

		<!-- Controls Section -->
		<div class="space-y-2.5">
			<p class="px-0.5 text-[11px] font-extrabold tracking-[0.14em] text-purple-200/65 uppercase">
				Controls
			</p>
			<div class="grid grid-cols-3 gap-2.5">
				<button
					type="button"
					onclick={() => {
						tapHaptic(ImpactStyle.Light);
						showMenu = false;
						showExitConfirm = true;
					}}
					class="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-rose-400/30 bg-rose-500/18 py-3.5 text-[11px] font-bold text-rose-300 active:scale-95"
				>
					<Power class="h-5 w-5" />
					<span>{isOwner ? 'End Room' : 'Leave Room'}</span>
				</button>
			</div>
		</div>
	</Sheet.Content>
</Sheet.Root>
