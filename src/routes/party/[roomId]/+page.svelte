<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ensureCarRaceEnabled, isCarRaceEnabled } from '#lib/apiConfig';
	import { isNativeApp } from '#lib/auth';
	import { auth } from '#lib/firebase';
	import { partySession } from '#lib/stores/partySession.svelte';
	import { partyYouTube } from '#lib/stores/partyYouTube.svelte';
	import ChatArea from '#lib/components/party/ChatArea.svelte';
	import PartyBottomNav from '#lib/components/party/PartyBottomNav.svelte';
	import PartyCarRaceFab from '#lib/components/party/PartyCarRaceFab.svelte';
	import PartyEmojiSheet from '#lib/components/party/PartyEmojiSheet.svelte';
	import PartyGiftPlayer from '#lib/components/party/PartyGiftPlayer.svelte';
	import PartyGiftSheet from '#lib/components/party/PartyGiftSheet.svelte';
	import PartyHeader from '#lib/components/party/PartyHeader.svelte';
	import PartySheets from '#lib/components/party/PartySheets.svelte';
	import PartyYouTubeModal from '#lib/components/party/PartyYouTubeModal.svelte';
	import PartyYouTubePlayer from '#lib/components/party/PartyYouTubePlayer.svelte';
	import SeatsArea from '#lib/components/party/SeatsArea.svelte';
	import VibeRaceSheet from '#lib/components/party/VibeRaceSheet.svelte';
	import { Button } from '#lib/components/ui/button';
	import {
		PARTY_MAX_CHAT_LENGTH,
		type PartyMiniTarget,
		type PartySeatState
	} from '#lib/party';
	import { onAuthStateChanged } from 'firebase/auth';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { Volume2, WifiOff } from '@lucide/svelte';

	let roomId = $derived((page.params.roomId ?? '').trim());

	let authReady = $state(false);
	let lastHandledRoomId = '';

	let chatDraft = $state('');
	let showEmojiSheet = $state(false);
	let showMembers = $state(false);
	let showExitConfirm = $state(false);
	let showMenu = $state(false);
	let showGift = $state(false);
	let lockedGiftTargetUid = $state<string | null>(null);
	let showSelfSeat = $state(false);
	let showCarRace = $state(false);
	let showYouTubeModal = $state(false);
	let carRaceEnabled = $state(isCarRaceEnabled());
	let vibeRaceSheetRef = $state<{ handleBackPress: () => boolean } | null>(null);
	let ytPlayerRef = $state<{ exitFullscreenIfOpen: () => boolean } | null>(null);
	let miniTarget = $state<PartyMiniTarget | null>(null);

	function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	async function handleMinimizeToPip() {
		tapHaptic(ImpactStyle.Light);
		ytPlayerRef?.exitFullscreenIfOpen();
		showEmojiSheet = false;
		showMembers = false;
		showExitConfirm = false;
		showMenu = false;
		showGift = false;
		showCarRace = false;
		showYouTubeModal = false;
		lockedGiftTargetUid = null;
		showSelfSeat = false;
		miniTarget = null;
		await goto('/home');
	}

	function closeAnyOpenSheet(): boolean {
		// Exact back priority: YouTube fullscreen -> YouTube modal -> Vibe Race -> other sheets -> PiP
		if (ytPlayerRef?.exitFullscreenIfOpen()) {
			return true;
		}
		if (showYouTubeModal) {
			if (!partyYouTube.isUpdating) showYouTubeModal = false;
			return true;
		}
		if (vibeRaceSheetRef?.handleBackPress()) {
			return true;
		}
		if (showEmojiSheet) {
			showEmojiSheet = false;
			return true;
		}
		if (miniTarget) {
			miniTarget = null;
			return true;
		}
		if (showSelfSeat) {
			showSelfSeat = false;
			return true;
		}
		if (showGift) {
			showGift = false;
			return true;
		}
		if (showMenu) {
			showMenu = false;
			return true;
		}
		if (showMembers) {
			showMembers = false;
			return true;
		}
		if (showExitConfirm) {
			showExitConfirm = false;
			return true;
		}
		return false;
	}

	// Bind / unbind synced RTDB YouTube stream for the currently active room session
	$effect(() => {
		const activeRoom = partySession.room;
		const sid = partySession.activeSessionId;
		if (activeRoom && sid) {
			partyYouTube.bindRoom(activeRoom.roomId, sid);
		} else {
			partyYouTube.unbind();
		}
	});

	// Auto-close emoji sheet if user leaves seat or is removed by host
	$effect(() => {
		if (!partySession.mySeat && showEmojiSheet) {
			showEmojiSheet = false;
		}
	});

	// Reactively attach or switch whenever route roomId changes while component stays mounted
	$effect(() => {
		const targetId = roomId;
		if (!authReady || !targetId) return;
		if (targetId === lastHandledRoomId) return;
		lastHandledRoomId = targetId;

		chatDraft = '';
		showEmojiSheet = false;
		showMembers = false;
		showExitConfirm = false;
		showMenu = false;
		showGift = false;
		showCarRace = false;
		showYouTubeModal = false;
		lockedGiftTargetUid = null;
		showSelfSeat = false;
		miniTarget = null;

		void partySession.joinOrAttach(targetId, false);
	});

	onMount(() => {
		let unsubAuth: (() => void) | null = null;
		let destroyed = false;

		void ensureCarRaceEnabled().then((enabled) => {
			if (!destroyed) carRaceEnabled = enabled;
		});

		if (auth.currentUser) {
			authReady = true;
		} else {
			unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
				if (unsubAuth) {
					unsubAuth();
					unsubAuth = null;
				}
				if (!firebaseUser) {
					void goto('/login', { replace: true });
					return;
				}
				authReady = true;
			});
		}

		// Android hardware Back button: close open sub-sheet/sheet first, otherwise minimize to floating PiP
		let removeBackListener: (() => void) | null = null;

		if (isNativeApp()) {
			void import('@capacitor/app').then(async ({ App }) => {
				if (destroyed) return;
				const handle = await App.addListener('backButton', () => {
					if (closeAnyOpenSheet()) return;
					void handleMinimizeToPip();
				});
				if (destroyed) {
					void handle.remove();
				} else {
					removeBackListener = () => {
						void handle.remove();
					};
				}
			});
		}

		return () => {
			destroyed = true;
			if (unsubAuth) unsubAuth();
			if (removeBackListener) removeBackListener();
			partyYouTube.unbind();
			// Intentionally keep partySession alive so navigating away smoothly shows PiP!
		};
	});

	async function handleSendChat() {
		const previousDraft = chatDraft;
		if (!previousDraft.trim()) return;
		showEmojiSheet = false;
		chatDraft = '';
		const ok = await partySession.sendChat(previousDraft);
		if (!ok) {
			chatDraft = previousDraft;
		}
	}

	async function handleSeatTap(seat: PartySeatState) {
		const activeRoom = partySession.room;
		if (!activeRoom || !partySession.myProfileSnap || partySession.seatBusy) return;
		tapHaptic(ImpactStyle.Light);

		if (seat.uid) {
			if (seat.uid === partySession.myUid && !partySession.isOwner) {
				showSelfSeat = true;
				return;
			}
			miniTarget = {
				uid: seat.uid,
				userId: seat.userId,
				username: seat.username,
				avatarUrl: seat.avatarUrl,
				gender: seat.gender,
				richLevel: seat.richLevel,
				charmLevel: seat.charmLevel,
				isOwner: seat.isOwner || seat.uid === activeRoom.ownerUid,
				seatNumber: seat.seatNumber
			};
			return;
		}

		if (seat.seatNumber === 1) {
			if (partySession.isOwner) {
				await partySession.seatMyselfOnOwnerSlot();
			}
			return;
		}

		if (partySession.isOwner) {
			await partySession.ownerToggleLockSeat(seat.seatNumber, !seat.locked);
			return;
		}

		if (seat.locked) {
			partySession.showToast('This seat is locked by the host');
			return;
		}

		await partySession.guestTakeOrSwitchSeat(seat);
	}

	async function handleConfirmExit() {
		const ok = await partySession.exitOrEndRoom(true);
		if (ok) {
			showExitConfirm = false;
		}
	}

	function handleMention(username: string) {
		const prefix = chatDraft && !chatDraft.endsWith(' ') ? ' ' : '';
		chatDraft = `${chatDraft}${prefix}@${username} `.slice(0, PARTY_MAX_CHAT_LENGTH);
	}
</script>

{#if partySession.isLoading && !partySession.room}
	<!-- Strictly Dark Stage Skeleton -->
	<div
		class="flex h-dvh w-full flex-col justify-between bg-[radial-gradient(circle_at_50%_14%,#3a0d54_0%,#190524_48%,#09020f_100%)] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-white"
	>
		<div class="mx-auto flex w-full max-w-[480px] items-center justify-between">
			<div class="h-11 w-44 animate-pulse rounded-full bg-white/10"></div>
			<div class="flex items-center gap-2">
				<div class="h-9 w-14 animate-pulse rounded-full bg-white/10"></div>
				<div class="h-9 w-9 animate-pulse rounded-full bg-white/10"></div>
			</div>
		</div>

		<div class="mx-auto grid w-full max-w-[480px] grid-cols-3 gap-4 px-4">
			{#each Array.from({ length: 6 }) as _, i (i)}
				<div class="flex flex-col items-center gap-2">
					<div class="h-16 w-16 animate-pulse rounded-full bg-purple-400/15"></div>
					<div class="h-3 w-12 animate-pulse rounded-full bg-white/10"></div>
				</div>
			{/each}
		</div>

		<div class="mx-auto h-11 w-full max-w-[480px] animate-pulse rounded-full bg-white/10"></div>
	</div>
{:else if partySession.loadError && !partySession.room}
	<div
		class="flex h-dvh w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_14%,#3a0d54_0%,#190524_48%,#09020f_100%)] px-6 text-center text-white select-none"
	>
		<div
			class="w-full max-w-xs rounded-[28px] border border-purple-300/20 bg-[#1a0726]/92 p-7 shadow-2xl backdrop-blur-xl"
		>
			<div
				class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-fuchsia-500/20 text-fuchsia-300"
			>
				<WifiOff class="h-7 w-7" />
			</div>
			<h2 class="mt-4 text-base font-extrabold text-white">Connection Issue</h2>
			<p class="mt-1.5 text-xs leading-relaxed text-purple-200/70">{partySession.loadError}</p>
			<div class="mt-5 flex flex-col gap-2">
				<Button
					type="button"
					onclick={() => void partySession.joinOrAttach(roomId, true)}
					class="h-11 w-full rounded-2xl bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#ff2e93] text-xs font-extrabold tracking-wider text-white uppercase"
				>
					Retry
				</Button>
				<Button
					type="button"
					variant="outline"
					onclick={() => goto('/home', { replace: true })}
					class="h-11 w-full rounded-2xl border-white/15 !bg-white/10 text-xs font-bold !text-white"
				>
					Back to Home
				</Button>
			</div>
		</div>
	</div>
{:else if partySession.room}
	<div
		class="relative flex h-dvh w-full flex-col overflow-hidden bg-[radial-gradient(circle_at_50%_12%,#3c0e57_0%,#190524_48%,#08020e_100%)] text-white select-none"
	>
		<!-- Ambient Stage Lighting -->
		<div
			class="pointer-events-none absolute -top-10 left-1/2 h-72 w-80 -translate-x-1/2 rounded-full bg-purple-600/28 blur-[95px]"
		></div>
		<div
			class="pointer-events-none absolute top-40 right-[-40px] h-52 w-52 rounded-full bg-fuchsia-600/18 blur-[85px]"
		></div>

		<!-- Toast Banner -->
		{#if partySession.toastMsg}
			<div
				class="pointer-events-none fixed top-[calc(4.5rem+env(safe-area-inset-top))] left-1/2 z-[95] -translate-x-1/2 rounded-full border border-purple-300/30 bg-[#1c0729]/95 px-4 py-1.5 text-xs font-bold text-white shadow-xl backdrop-blur-xl"
			>
				{partySession.toastMsg}
			</div>
		{/if}

		<!-- Full-Screen Realtime Gift Player (Flying Thumbnail -> Synced SVGA / Zero-Icon MP4) -->
		<PartyGiftPlayer
			event={partySession.activeGiftEvent}
			getServerNowMs={() => partySession.getServerNowMs()}
			onFinished={(eventId) => partySession.finishGiftEvent(eventId)}
		/>

		<!-- 1. TOP HEADER -->
		<PartyHeader
			room={partySession.room}
			isOwner={partySession.isOwner}
			ownerFollowLoaded={partySession.ownerFollowLoaded}
			isFollowingOwner={partySession.isFollowingOwner}
			isFollowingOwnerBusy={partySession.isFollowingOwnerBusy}
			totalOnlineCount={partySession.totalOnlineCount}
			onOpenOwnerProfile={() => {
				const r = partySession.room;
				if (!r) return;
				miniTarget = {
					uid: r.ownerUid,
					userId: r.ownerUserId,
					username: r.ownerUsername,
					avatarUrl: r.ownerAvatarUrl,
					gender: r.ownerGender,
					richLevel: r.ownerRichLevel,
					charmLevel: r.ownerCharmLevel,
					isOwner: true,
					seatNumber: 1
				};
			}}
			onQuickFollowOwner={() => void partySession.followOwnerQuick()}
			onOpenMembers={() => {
				tapHaptic(ImpactStyle.Light);
				showMembers = true;
			}}
			onMinimize={handleMinimizeToPip}
			onOpenExit={() => {
				tapHaptic(ImpactStyle.Light);
				showExitConfirm = true;
			}}
		/>

		<!-- Status Pills (Browser Autoplay Tap-to-Enable / Host Reconnecting) -->
		{#if partySession.audioBlocked && !partySession.speakerMuted}
			<div class="relative z-20 mx-auto w-full max-w-[480px] px-4 pb-1">
				<button
					type="button"
					onclick={() => partySession.resumeBlockedAudio()}
					class="flex w-full items-center justify-center gap-1.5 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/20 px-3 py-1 text-[11px] font-bold text-fuchsia-200 backdrop-blur-md active:scale-95"
				>
					<Volume2 class="h-3.5 w-3.5" />
					<span>Tap to enable live room audio</span>
				</button>
			</div>
		{/if}

		{#if !partySession.isOwner && partySession.ownerOfflineRemSec > 0}
			<div class="relative z-20 mx-auto w-full max-w-[480px] px-4 pb-1">
				<div
					class="rounded-full border border-amber-400/35 bg-amber-500/18 px-3 py-1 text-center text-[11px] font-bold text-amber-200"
				>
					Host reconnecting... {partySession.ownerOfflineRemSec}s
				</div>
			</div>
		{/if}

		<!-- 1B. SYNCED YOUTUBE STREAM STAGE (When Active) -->
		{#if partyYouTube.state}
			<PartyYouTubePlayer
				bind:this={ytPlayerRef}
				ytState={partyYouTube.state}
				isOwner={partySession.isOwner}
				isBusy={partyYouTube.isUpdating}
				chatMessages={partySession.chatMessages}
				membersMap={partySession.membersMap}
				getServerNowMs={() => partySession.getServerNowMs()}
				onOwnerTogglePlay={(nextStatus, sec) =>
					void partyYouTube.ownerSetPlayback(nextStatus, sec)}
				onOwnerSeek={(sec) => void partyYouTube.ownerSeek(sec)}
				onOwnerChangeVideo={() => {
					showYouTubeModal = true;
				}}
				onOwnerStop={() => void partyYouTube.ownerStop()}
			/>
		{/if}

		<!-- 2. SEATS AREA (Compact 3x2 / 4+5 when YouTube is active) -->
		<SeatsArea
			seatLayout={partySession.seatLayout}
			seats={partySession.orderedSeats}
			myUid={partySession.myUid}
			speakingLevels={partySession.speakingLevels}
			seatReactions={partySession.seatReactions}
			isBusy={partySession.seatBusy}
			compact={partyYouTube.isActive}
			onSeatTap={handleSeatTap}
		/>

		<!-- 3. EPHEMERAL LIVE CHAT AREA (Floats inside YouTube stage when video is playing) -->
		{#if !partyYouTube.isActive}
			<ChatArea messages={partySession.chatMessages} />
		{/if}

		<!-- 4. BOTTOM NAVIGATION BAR -->
		<PartyBottomNav
			mySeat={partySession.mySeat}
			speakerMuted={partySession.speakerMuted}
			isLocalSpeaking={partySession.isLocalSpeaking}
			bind:chatDraft
			isSendingChat={partySession.isSendingChat}
			{showEmojiSheet}
			onToggleMic={() => void partySession.toggleSelfMic()}
			onToggleSpeaker={() => partySession.toggleSpeaker()}
			onOpenEmojiSheet={() => {
				if (!partySession.mySeat) return;
				showEmojiSheet = true;
			}}
			onCloseEmojiSheet={() => (showEmojiSheet = false)}
			onSendChat={handleSendChat}
			onOpenMenu={() => {
				tapHaptic(ImpactStyle.Light);
				carRaceEnabled = isCarRaceEnabled();
				showMenu = true;
			}}
			onOpenGift={() => {
				tapHaptic(ImpactStyle.Light);
				lockedGiftTargetUid = null;
				showGift = true;
			}}
		/>

		<!-- Floating Draggable Car Race Shortcut Circle (No Text, Tap -> Vibe Race Sheet) -->
		<PartyCarRaceFab
			visible={carRaceEnabled && !showCarRace}
			onOpen={() => {
				showCarRace = true;
			}}
		/>

		<!-- 5. REALTIME LOTTIE SEAT REACTIONS BOTTOM SHEET -->
		<PartyEmojiSheet
			bind:open={showEmojiSheet}
			onSelectEmoji={(emojiId) => void partySession.sendSeatReaction(emojiId)}
		/>

		<!-- 6. PARTY GIFT SHEET (Multi-recipient OR Profile Locked Single-Recipient) -->
		<PartyGiftSheet
			bind:open={showGift}
			roomId={partySession.room.roomId}
			myUid={partySession.myUid}
			seats={partySession.orderedSeats}
			lockedTargetUid={lockedGiftTargetUid}
			onToast={(msg) => partySession.showToast(msg)}
		/>

		<!-- 7. VIBE RACE BOTTOM SHEET (Portrait, Zero X Button, Nested Speed/Rules/History Sub-Sheets) -->
		{#if carRaceEnabled}
			<VibeRaceSheet
				bind:this={vibeRaceSheetRef}
				bind:open={showCarRace}
				roomId={partySession.room.roomId}
				onToast={(msg) => partySession.showToast(msg)}
			/>
		{/if}

		<!-- 7B. ADD YOUTUBE URL MODAL (Owner Only) -->
		{#if partySession.isOwner}
			<PartyYouTubeModal
				bind:open={showYouTubeModal}
				isCurrentlyPlaying={partyYouTube.isActive}
				isBusy={partyYouTube.isUpdating}
				onPlayUrl={(rawUrl) => partyYouTube.ownerStartUrl(rawUrl)}
				onStopStream={() => partyYouTube.ownerStop()}
			/>
		{/if}

		<!-- 8. SHADCN BOTTOM SHEETS & EXIT CONFIRM DIALOG -->
		<PartySheets
			room={partySession.room}
			myUid={partySession.myUid}
			isOwner={partySession.isOwner}
			members={partySession.membersList}
			seats={partySession.orderedSeats}
			speakerMuted={partySession.speakerMuted}
			mySeat={partySession.mySeat}
			{carRaceEnabled}
			isYouTubeActive={partyYouTube.isActive}
			bind:showMembers
			bind:showExitConfirm
			bind:showMenu
			bind:showSelfSeat
			bind:miniTarget
			isExiting={partySession.isExiting}
			ownerFollowState={partySession.isFollowingOwner}
			onConfirmExit={handleConfirmExit}
			onSelectMember={(member) => {
				miniTarget = {
					uid: member.uid,
					userId: member.userId,
					username: member.username,
					avatarUrl: member.avatarUrl,
					gender: member.gender,
					richLevel: member.richLevel,
					charmLevel: member.charmLevel,
					isOwner: member.uid === partySession.room?.ownerUid,
					seatNumber: partySession.orderedSeats.find((s) => s.uid === member.uid)?.seatNumber ?? null
				};
			}}
			onMention={handleMention}
			onOpenGiftForUser={(targetUid) => {
				tapHaptic(ImpactStyle.Light);
				lockedGiftTargetUid = targetUid;
				showGift = true;
			}}
			onOpenCarRace={() => {
				showCarRace = true;
			}}
			onOpenYouTube={() => {
				showYouTubeModal = true;
			}}
			onToggleSpeaker={() => partySession.toggleSpeaker()}
			onToggleSelfMic={() => void partySession.toggleSelfMic()}
			onLeaveSelfSeat={() => void partySession.leaveSelfSeat()}
			onOwnerMuteGuest={(num, mute) => void partySession.ownerMuteGuest(num, mute)}
			onOwnerKickGuest={(num, lockAfter) => void partySession.ownerKickGuest(num, lockAfter)}
			onOwnerToggleLockSeat={(num, locked) => void partySession.ownerToggleLockSeat(num, locked)}
			onOwnerMuteAllGuests={() => void partySession.ownerMuteAllGuests()}
			onOwnerLockAllEmpty={(lock) => void partySession.ownerLockAllEmpty(lock)}
			onRefreshRoom={() => void partySession.joinOrAttach(roomId, true)}
			onOwnerFollowChanged={(following) => partySession.setOwnerFollowState(following)}
			onToast={(msg) => partySession.showToast(msg)}
		/>
	</div>
{/if}
