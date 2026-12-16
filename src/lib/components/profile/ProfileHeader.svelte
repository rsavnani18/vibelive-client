<script lang="ts">
	import { goto } from '$app/navigation';
	import AvatarFrame from '#lib/components/profile/AvatarFrame.svelte';
	import LevelPill from '#lib/components/profile/LevelPill.svelte';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { Check, ChevronRight, Copy, MapPin } from '@lucide/svelte';

	let {
		avatarUrl = '',
		username = '',
		userId = '',
		gender = '',
		richLevel = 0,
		charmLevel = 0,
		city = '',
		country = '',
		frameId = ''
	}: {
		avatarUrl?: string;
		username?: string;
		userId?: string;
		gender?: string;
		richLevel?: number;
		charmLevel?: number;
		city?: string;
		country?: string;
		frameId?: string;
	} = $props();

	let copied = $state(false);

	let isFemale = $derived(gender.toLowerCase() === 'female');
	let displayLevel = $derived(isFemale ? charmLevel : richLevel);
	let locationLabel = $derived(
		[city, country].filter((part) => part && part.trim() !== '').join(', ')
	);

	async function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		try {
			await Haptics.impact({ style });
		} catch {
			// Browser fallback
		}
	}

	async function handleOpenMyProfile() {
		await tapHaptic(ImpactStyle.Light);
		await goto('/profile/my-profile');
	}

	async function handleCopyId(e: MouseEvent) {
		e.stopPropagation();
		if (!userId) return;
		await tapHaptic(ImpactStyle.Light);

		try {
			await navigator.clipboard.writeText(userId);
			copied = true;
			setTimeout(() => {
				copied = false;
			}, 1800);
		} catch {
			// Clipboard unavailable
		}
	}
</script>

<section
	class="rounded-[26px] border border-pink-200/70 bg-white/95 p-4 shadow-[0_12px_34px_rgba(255,46,147,0.1)] backdrop-blur-xl dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_20px_50px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.1)]"
>
	<div class="flex items-center justify-between gap-3">
		<div class="flex min-w-0 flex-1 items-center gap-3.5">
			<button
				type="button"
				onclick={handleOpenMyProfile}
				aria-label="Open my profile"
				class="shrink-0 rounded-full transition outline-none active:scale-95"
			>
				<AvatarFrame {avatarUrl} {username} size="md" {frameId} />
			</button>

			<div class="min-w-0 flex-1">
				<button
					type="button"
					onclick={handleOpenMyProfile}
					class="block max-w-full text-left transition outline-none active:opacity-75"
				>
					<h2
						class="truncate text-[17px] font-extrabold tracking-tight text-zinc-900 dark:text-white"
					>
						{username || 'VibeLive User'}
					</h2>
				</button>

				<div class="mt-1.5 flex flex-wrap items-center gap-1.5">
					<LevelPill kind={isFemale ? 'charm' : 'rich'} level={displayLevel} />

					{#if locationLabel}
						<span
							class="inline-flex max-w-[165px] items-center gap-1 rounded-full border border-pink-200 bg-pink-50 px-2 py-0.5 text-[10px] font-semibold text-pink-800 dark:border-pink-300/15 dark:bg-white/10 dark:text-pink-100/85"
						>
							<MapPin class="h-2.5 w-2.5 shrink-0 text-[#ff2e93]" />
							<span class="truncate">{locationLabel}</span>
						</span>
					{/if}
				</div>

				{#if userId}
					<div class="mt-1.5 flex items-center gap-1.5">
						<span
							class="font-mono text-xs font-semibold tracking-[0.08em] text-zinc-500 dark:text-pink-200/75"
						>
							ID: {userId}
						</span>
						<button
							type="button"
							onclick={handleCopyId}
							aria-label="Copy User ID"
							class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-pink-100/80 text-pink-600 transition hover:bg-pink-200/80 active:scale-90 dark:bg-white/10 dark:text-pink-200/80 dark:hover:bg-white/15"
						>
							{#if copied}
								<Check class="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
							{:else}
								<Copy class="h-3 w-3" />
							{/if}
						</button>
					</div>
				{/if}
			</div>
		</div>

		<button
			type="button"
			onclick={handleOpenMyProfile}
			aria-label="Go to my profile"
			class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:bg-pink-50 hover:text-[#ff2e93] active:scale-90 dark:text-pink-200/60 dark:hover:bg-white/10 dark:hover:text-white"
		>
			<ChevronRight class="h-5 w-5" />
		</button>
	</div>
</section>
