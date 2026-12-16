<script lang="ts">
	import type { LevelTrackProgress } from '#lib/stores/levelBadges.svelte';
	import AvatarFrame from '#lib/components/profile/AvatarFrame.svelte';
	import LevelPill from '#lib/components/profile/LevelPill.svelte';

	let {
		progress,
		username = 'VibeLive User',
		avatarUrl = '',
		frameId = ''
	}: {
		progress: LevelTrackProgress;
		username?: string;
		avatarUrl?: string;
		frameId?: string;
	} = $props();

	function formatCoins(val: number): string {
		return new Intl.NumberFormat('en-IN').format(Math.max(0, Math.floor(val || 0)));
	}

	let nextLevelNum = $derived(Math.min(progress.maxLevel, progress.level + 1));
	let barBackground = $derived(
		progress.badge.isGradient
			? `linear-gradient(90deg, ${progress.badge.bgFrom}, ${progress.badge.bgVia}, ${progress.badge.bgTo})`
			: progress.badge.bgFrom
	);
</script>

<section
	class="rounded-[26px] border border-pink-200/75 bg-white/95 p-4 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
>
	<div class="flex items-center gap-3">
		<AvatarFrame {avatarUrl} {username} size="sm" {frameId} />

		<div class="min-w-0 flex-1">
			<div class="flex items-center gap-2">
				<p class="truncate text-sm font-extrabold text-zinc-900 dark:text-white">
					{username || 'VibeLive User'}
				</p>
				<LevelPill kind={progress.kind} level={progress.level} badgeStyle={progress.badge} />
			</div>
			<p class="mt-0.5 truncate text-xs font-medium text-zinc-500 dark:text-pink-200/65">
				{progress.kind === 'rich' ? 'Rich Level' : 'Charm Level'} &bull; {progress.badge.tierName}
			</p>
		</div>
	</div>

	<div class="mt-4">
		<div class="flex items-center justify-between gap-2 text-xs">
			{#if progress.isMaxLevel}
				<span class="font-bold text-amber-600 dark:text-amber-300">
					Maximum Level {progress.maxLevel} Reached
				</span>
			{:else}
				<span class="font-semibold text-zinc-700 dark:text-pink-100/85">
					Next target: <strong>Lv.{nextLevelNum}</strong> &bull; {formatCoins(progress.nextTarget)}
				</span>
			{/if}

			<LevelPill
				kind={progress.kind}
				level={progress.isMaxLevel ? progress.maxLevel : nextLevelNum}
			/>
		</div>

		<!-- Progress Bar -->
		<div class="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-zinc-200/90 dark:bg-white/12">
			<div
				style="width: {Math.max(4, Math.min(100, progress.progressPercent))}%; background: {barBackground};"
				class="h-full rounded-full transition-all duration-500"
			></div>
		</div>

		<div class="mt-2 flex items-center justify-between text-[11px] font-semibold">
			<span class="font-mono text-zinc-600 dark:text-pink-200/75">
				{formatCoins(progress.totalCoins)} / {formatCoins(progress.nextTarget)}
			</span>

			{#if progress.isMaxLevel}
				<span class="text-emerald-600 dark:text-emerald-300">Sovereign Tier Complete</span>
			{:else}
				<span class="text-[#ff2e93] dark:text-[#ff6bb5]">
					{formatCoins(progress.remainingCoins)} to Lv.{nextLevelNum}
				</span>
			{/if}
		</div>
	</div>
</section>
