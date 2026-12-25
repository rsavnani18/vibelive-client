<script lang="ts">
	import LottieEmoji from '#lib/components/party/LottieEmoji.svelte';
	import type { PartySeatReaction } from '#lib/partyEmojis';
	import { formatCompactGiftCount } from '#lib/partyGifts';
	import type { PartySeatState } from '#lib/party';
	import { Crown, Gift, Lock, MicOff, Plus, UserRound } from '@lucide/svelte';

	let {
		seatLayout = 6,
		seats = [],
		myUid = '',
		speakingLevels = {},
		seatReactions = {},
		isBusy = false,
		compact = false,
		onSeatTap
	}: {
		seatLayout?: 6 | 9;
		seats?: PartySeatState[];
		myUid?: string;
		speakingLevels?: Record<string, number>;
		seatReactions?: Record<string, PartySeatReaction>;
		isBusy?: boolean;
		compact?: boolean;
		onSeatTap: (seat: PartySeatState) => void;
	} = $props();

	let ownerSeat = $derived(seats.find((s) => s.seatNumber === 1) ?? null);
	let nineGuestSeats = $derived(seats.filter((s) => s.seatNumber >= 2 && s.seatNumber <= 9));
	let compactNineTopRow = $derived(seats.slice(0, 4));
	let compactNineBottomRow = $derived(seats.slice(4, 9));

	function getGenderSymbol(gender: string): string {
		if (gender === 'female') return '♀';
		if (gender === 'male') return '♂';
		return '';
	}

	function getDisplayLevel(seat: PartySeatState): number {
		return seat.gender === 'female' ? seat.charmLevel : seat.richLevel;
	}
</script>

{#snippet seatCell(seat: PartySeatState, sizeMode: 'lg' | 'md' | 'sm' | 'xs')}
	{@const occupied = Boolean(seat.uid)}
	{@const isOwnerSeat = seat.seatNumber === 1}
	{@const isMuted = seat.muted || seat.mutedByOwner}
	{@const soundLevel = occupied ? speakingLevels[seat.uid] ?? 0 : 0}
	{@const isSpeaking = occupied && !isMuted && soundLevel >= 3}
	{@const genderSymbol = getGenderSymbol(seat.gender)}
	{@const displayLevel = getDisplayLevel(seat)}
	{@const seatKey = `seat_${seat.seatNumber}`}
	{@const activeReaction = occupied ? seatReactions[seatKey] : undefined}
	{@const showReaction = Boolean(activeReaction && activeReaction.uid === seat.uid)}
	{@const circleClass =
		sizeMode === 'lg'
			? 'h-[82px] w-[82px]'
			: sizeMode === 'md'
				? 'h-[62px] w-[62px]'
				: sizeMode === 'sm'
					? 'h-[54px] w-[54px]'
					: 'h-[48px] w-[48px]'}
	{@const isDense = sizeMode === 'sm' || sizeMode === 'xs'}

	<button
		type="button"
		disabled={isBusy}
		onclick={() => onSeatTap(seat)}
		aria-label={occupied
			? `${seat.username || 'User'} on seat ${seat.seatNumber}`
			: seat.locked
				? `Seat ${seat.seatNumber} locked`
				: `Seat ${seat.seatNumber} empty`}
		class="group relative flex min-w-0 flex-col items-center transition-transform outline-none active:scale-95 disabled:opacity-75"
	>
		<!-- Circular Seat Slot -->
		<div
			data-party-seat-uid={occupied ? seat.uid : undefined}
			class="relative flex items-center justify-center {circleClass}"
		>
			{#if occupied}
				<!-- Purple Electric Lightning Aura (Bijli Effect) -->
				<div
					class="pointer-events-none absolute {isDense
						? '-inset-1.5'
						: '-inset-2.5'} rounded-full transition-opacity duration-200 {isSpeaking
						? 'opacity-100'
						: isMuted
							? 'opacity-40'
							: 'opacity-80'}"
				>
					<!-- Ambient Purple Plasma Glow -->
					<div
						class="absolute inset-1 rounded-full bg-purple-500/45 blur-md {isSpeaking
							? 'animate-pulse bg-fuchsia-500/65'
							: ''}"
					></div>

					<!-- Spinning Electric Plasma Ring -->
					<div class="lightning-ring absolute inset-[4px] rounded-full"></div>

					<!-- Jagged Electric Bijli Arcs (SVG) -->
					<svg
						viewBox="0 0 100 100"
						class="lightning-svg-a absolute inset-0 h-full w-full overflow-visible"
						fill="none"
					>
						<path
							d="M 50 3 L 54 9 L 61 6 L 67 12 L 75 11 L 78 19 L 86 22"
							stroke="#e879f9"
							stroke-width={isSpeaking ? 2.4 : 1.8}
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
						<path
							d="M 94 46 L 89 53 L 95 60 L 88 67 L 91 75 L 82 80"
							stroke="#c084fc"
							stroke-width={isSpeaking ? 2.4 : 1.8}
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
						<path
							d="M 54 96 L 47 91 L 39 95 L 33 88 L 24 90 L 19 82"
							stroke="#f0abfc"
							stroke-width={isSpeaking ? 2.4 : 1.7}
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>

					<svg
						viewBox="0 0 100 100"
						class="lightning-svg-b absolute inset-0 h-full w-full overflow-visible"
						fill="none"
					>
						<path
							d="M 14 22 L 19 29 L 11 36 L 16 44 L 8 51 L 14 59"
							stroke="#d946ef"
							stroke-width={isSpeaking ? 2.5 : 1.8}
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
						<path
							d="M 22 14 L 30 10 L 36 15 L 44 7 L 52 12"
							stroke="#ffffff"
							stroke-opacity="0.85"
							stroke-width="1.3"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
						<path
							d="M 80 83 L 72 88 L 65 84 L 58 93"
							stroke="#e9d5ff"
							stroke-opacity="0.9"
							stroke-width="1.4"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>
				</div>

				<!-- Occupied Avatar Circle -->
				<div
					class="relative z-10 h-full w-full rounded-full p-[2.5px] {isOwnerSeat
						? 'bg-gradient-to-tr from-purple-500 via-fuchsia-400 to-amber-300 shadow-[0_0_22px_rgba(168,85,247,0.75)]'
						: seat.uid === myUid
							? 'bg-gradient-to-tr from-violet-500 via-fuchsia-400 to-pink-400 shadow-[0_0_18px_rgba(192,132,252,0.7)]'
							: 'bg-gradient-to-tr from-purple-600 via-violet-400 to-fuchsia-400 shadow-[0_0_16px_rgba(168,85,247,0.6)]'}"
				>
					<div class="h-full w-full overflow-hidden rounded-full border-2 border-[#170624] bg-[#2a0c3d]">
						{#if seat.avatarUrl}
							<img
								src={seat.avatarUrl}
								alt={seat.username}
								draggable="false"
								class="h-full w-full object-cover"
							/>
						{:else}
							<div class="flex h-full w-full items-center justify-center">
								<UserRound
									class={`${sizeMode === 'lg' ? 'h-9 w-9' : isDense ? 'h-5 w-5' : 'h-6 w-6'} text-purple-200/75`}
								/>
							</div>
						{/if}
					</div>
				</div>

				<!-- Realtime Lottie Reaction Overlay on top of Avatar -->
				{#if showReaction && activeReaction}
					{#key `${activeReaction.emojiId}_${activeReaction.createdAt}`}
						<div
							class="reaction-pop pointer-events-none absolute -inset-2 z-30 flex items-center justify-center drop-shadow-[0_6px_14px_rgba(0,0,0,0.75)]"
						>
							<LottieEmoji emojiId={activeReaction.emojiId} loop={true} />
						</div>
					{/key}
				{/if}

				<!-- Owner Crown Badge on Seat 1 -->
				{#if isOwnerSeat}
					<span
						class="absolute -top-2.5 left-1/2 z-20 -translate-x-1/2 rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 p-1 text-[#2a0a18] shadow-[0_0_10px_rgba(251,191,36,0.65)]"
					>
						<Crown class={sizeMode === 'lg' ? 'h-3.5 w-3.5' : 'h-2.5 w-2.5'} />
					</span>
				{/if}

				<!-- Muted Badge -->
				{#if isMuted}
					<span
						class="absolute top-0 right-0 z-20 flex {sizeMode === 'lg'
							? 'h-6 w-6'
							: isDense
								? 'h-4 w-4'
								: 'h-5 w-5'} items-center justify-center rounded-full border-2 border-[#170624] bg-rose-500 text-white shadow-sm"
					>
						<MicOff class={sizeMode === 'lg' ? 'h-3 w-3' : 'h-2.5 w-2.5'} />
					</span>
				{/if}

				<!-- Compact Level Pill -->
				<span
					class="absolute -bottom-1.5 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/50 px-1.5 py-[1px] {sizeMode ===
					'xs'
						? 'text-[8px]'
						: 'text-[9px]'} leading-tight font-extrabold whitespace-nowrap text-white shadow-sm {seat.gender ===
					'female'
						? 'bg-gradient-to-r from-pink-500 to-fuchsia-500'
						: 'bg-gradient-to-r from-purple-600 to-amber-500'}"
				>
					Lv.{displayLevel}
				</span>
			{:else}
				<!-- Empty or Locked Circle Seat -->
				<div
					class="relative flex h-full w-full items-center justify-center rounded-full border backdrop-blur-md transition-all group-hover:scale-105 {seat.locked
						? 'border-amber-400/35 bg-black/45 text-amber-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
						: 'border-purple-300/30 bg-white/[0.07] text-purple-200/80 shadow-[0_6px_18px_rgba(124,58,237,0.22),inset_0_1px_0_rgba(255,255,255,0.16)] group-hover:border-fuchsia-400/60 group-hover:text-white'}"
				>
					{#if seat.locked}
						<Lock class={sizeMode === 'lg' ? 'h-6 w-6' : isDense ? 'h-4 w-4' : 'h-5 w-5'} />
					{:else}
						<Plus
							class={sizeMode === 'lg' ? 'h-7 w-7' : isDense ? 'h-4 w-4' : 'h-5 w-5'}
							strokeWidth={2.2}
						/>
					{/if}
				</div>
			{/if}
		</div>

		<!-- Name + Gender -->
		<p
			class="{isDense ? 'mt-2' : 'mt-2.5'} flex {sizeMode === 'xs'
				? 'max-w-[62px] text-[10px]'
				: 'max-w-[84px] text-[11px]'} items-center justify-center gap-0.5 truncate leading-tight font-bold {occupied
				? 'text-white'
				: 'text-purple-200/60'}"
		>
			{#if occupied}
				<span class="truncate">{seat.username || 'User'}</span>
				{#if genderSymbol}
					<span
						class="shrink-0 text-[10px] {seat.gender === 'female'
							? 'text-pink-300'
							: 'text-sky-300'}"
					>
						{genderSymbol}
					</span>
				{/if}
			{:else if isOwnerSeat}
				<span class="text-amber-300">Host</span>
			{:else if seat.locked}
				<span class="text-amber-200/75">Locked</span>
			{:else}
				<span>Seat {seat.seatNumber}</span>
			{/if}
		</p>

		<!-- Gift Count Pill -->
		<div
			class="mt-1 inline-flex items-center gap-1 rounded-full border border-white/12 bg-black/40 {sizeMode ===
			'xs'
				? 'px-1.5 text-[9px]'
				: 'px-2 text-[10px]'} py-[1px] font-bold text-purple-100/90 backdrop-blur-sm"
		>
			<Gift class="h-2.5 w-2.5 text-fuchsia-400" />
			<span class="tabular-nums">{formatCompactGiftCount(seat.giftCount)}</span>
		</div>
	</button>
{/snippet}

<!-- Gradient Stage Backdrop Behind Seats -->
<section
	class="relative mx-auto w-full max-w-[480px] px-3 {compact
		? 'flex min-h-0 flex-1 flex-col justify-center overflow-y-auto py-1'
		: 'shrink-0 pt-1 pb-2'}"
>
	<div
		class="relative overflow-hidden rounded-[26px] border border-purple-300/14 bg-[radial-gradient(ellipse_at_50%_15%,rgba(168,85,247,0.32)_0%,rgba(109,28,118,0.22)_46%,rgba(16,4,26,0.52)_100%)] {compact
			? 'px-2 py-3.5'
			: 'px-2 py-4'} shadow-[0_18px_40px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.1)]"
	>
		<!-- Subtle Stage Top Aura -->
		<div
			class="pointer-events-none absolute -top-12 left-1/2 h-32 w-56 -translate-x-1/2 rounded-full bg-fuchsia-500/25 blur-3xl"
		></div>

		{#if compact}
			{#if seatLayout === 9}
				<!-- Compact 9-Seat YouTube Mode: Top 4 (Host + 2..4) | Bottom 5 (5..9) -->
				<div class="relative z-10 flex flex-col gap-3">
					<div class="grid w-full grid-cols-4 gap-1">
						{#each compactNineTopRow as seat (seat.seatNumber)}
							{@render seatCell(seat, 'sm')}
						{/each}
					</div>
					<div class="grid w-full grid-cols-5 gap-1">
						{#each compactNineBottomRow as seat (seat.seatNumber)}
							{@render seatCell(seat, 'xs')}
						{/each}
					</div>
				</div>
			{:else}
				<!-- Compact 6-Seat YouTube Mode: Clean 3x2 Grid -->
				<div class="relative z-10 grid w-full grid-cols-3 gap-x-2 gap-y-3">
					{#each seats.slice(0, 6) as seat (seat.seatNumber)}
						{@render seatCell(seat, 'sm')}
					{/each}
				</div>
			{/if}
		{:else if seatLayout === 9 && ownerSeat}
			<!-- Standard 9-Seat Audio Room -->
			<div class="relative z-10 flex flex-col items-center gap-3.5">
				{@render seatCell(ownerSeat, 'lg')}

				<div class="grid w-full grid-cols-4 gap-x-1.5 gap-y-3.5">
					{#each nineGuestSeats as seat (seat.seatNumber)}
						{@render seatCell(seat, 'md')}
					{/each}
				</div>
			</div>
		{:else}
			<!-- Standard 6-Seat Audio Room -->
			<div class="relative z-10 grid w-full grid-cols-3 gap-x-2 gap-y-4">
				{#each seats.slice(0, 6) as seat (seat.seatNumber)}
					{@render seatCell(seat, 'md')}
				{/each}
			</div>
		{/if}
	</div>
</section>

<style>
	.reaction-pop {
		animation: reaction-pop-in 0.24s cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	@keyframes reaction-pop-in {
		0% {
			opacity: 0;
			transform: scale(0.45);
		}
		100% {
			opacity: 1;
			transform: scale(1);
		}
	}

	.lightning-ring {
		background: conic-gradient(
			from 0deg,
			rgba(168, 85, 247, 0) 0deg,
			rgba(192, 132, 252, 0.95) 36deg,
			rgba(255, 255, 255, 0.95) 48deg,
			rgba(217, 70, 239, 0.9) 62deg,
			rgba(168, 85, 247, 0) 115deg,
			rgba(168, 85, 247, 0) 180deg,
			rgba(192, 132, 252, 0.95) 218deg,
			rgba(255, 255, 255, 0.9) 230deg,
			rgba(232, 121, 249, 0.9) 246deg,
			rgba(168, 85, 247, 0) 300deg
		);
		filter: blur(1.2px) drop-shadow(0 0 8px rgba(168, 85, 247, 0.9));
		animation: lightning-spin 2.2s linear infinite;
	}

	.lightning-svg-a {
		filter: drop-shadow(0 0 5px rgba(217, 70, 239, 0.95))
			drop-shadow(0 0 10px rgba(168, 85, 247, 0.85));
		animation: lightning-crackle-a 1.45s steps(2, end) infinite;
	}

	.lightning-svg-b {
		filter: drop-shadow(0 0 5px rgba(192, 132, 252, 0.95))
			drop-shadow(0 0 10px rgba(147, 51, 234, 0.85));
		animation: lightning-crackle-b 1.75s steps(2, end) infinite;
	}

	@keyframes lightning-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@keyframes lightning-crackle-a {
		0%,
		14%,
		100% {
			opacity: 0.95;
			transform: rotate(0deg) scale(1);
		}
		22% {
			opacity: 0.2;
			transform: rotate(18deg) scale(1.04);
		}
		36% {
			opacity: 1;
			transform: rotate(-12deg) scale(1.02);
		}
		54% {
			opacity: 0.15;
			transform: rotate(28deg) scale(0.98);
		}
		70% {
			opacity: 0.95;
			transform: rotate(-22deg) scale(1.05);
		}
		84% {
			opacity: 0.3;
			transform: rotate(10deg) scale(1);
		}
	}

	@keyframes lightning-crackle-b {
		0%,
		20%,
		100% {
			opacity: 0.2;
			transform: rotate(-16deg) scale(0.99);
		}
		30% {
			opacity: 1;
			transform: rotate(14deg) scale(1.05);
		}
		48% {
			opacity: 0.25;
			transform: rotate(-28deg) scale(1);
		}
		64% {
			opacity: 0.95;
			transform: rotate(22deg) scale(1.03);
		}
		80% {
			opacity: 0.1;
			transform: rotate(-8deg) scale(0.98);
		}
	}
</style>
