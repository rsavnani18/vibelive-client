<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { ensureCarRaceEnabled, isCarRaceEnabled, wakeGamesEngine } from '#lib/apiConfig';
	import { isNativeApp } from '#lib/auth';
	import { auth } from '#lib/firebase';
	import carRaceIcon from '#lib/assets/games/car-race.png';
	import BottomNav from '#lib/components/layout/BottomNav.svelte';
	import VibeRaceSheet from '#lib/components/party/VibeRaceSheet.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { Gamepad2, Loader2 } from '@lucide/svelte';

	interface GameTile {
		id: 'car_race';
		name: string;
		icon: string;
		enabled: boolean;
	}

	let isCheckingAuth = $state(true);
	let carRaceEnabled = $state(isCarRaceEnabled());
	let showCarRace = $state(false);
	let vibeRaceSheetRef = $state<{ handleBackPress: () => boolean } | null>(null);

	let toastMsg = $state('');
	let toastTimer: ReturnType<typeof setTimeout> | null = null;

	let gamesList = $derived<GameTile[]>(
		[
			{
				id: 'car_race' as const,
				name: 'Vibe Race',
				icon: carRaceIcon,
				enabled: carRaceEnabled
			}
		].filter((g) => g.enabled)
	);

	function showToast(msg: string) {
		if (toastTimer) clearTimeout(toastTimer);
		toastMsg = msg;
		toastTimer = setTimeout(() => {
			if (toastMsg === msg) toastMsg = '';
		}, 2600);
	}

	function openGame(gameId: GameTile['id']) {
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		if (gameId === 'car_race') {
			showCarRace = true;
		}
	}

	onMount(() => {
		let destroyed = false;
		let removeBackListener: (() => void) | null = null;

		void wakeGamesEngine();
		void ensureCarRaceEnabled().then((enabled) => {
			if (!destroyed) carRaceEnabled = enabled;
		});

		const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
			unsubscribe();
			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}
			isCheckingAuth = false;
		});

		if (isNativeApp()) {
			void import('@capacitor/app').then(async ({ App }) => {
				if (destroyed) return;
				const handle = await App.addListener('backButton', () => {
					if (vibeRaceSheetRef?.handleBackPress()) return;
					if (showCarRace) {
						showCarRace = false;
						return;
					}
					void goto('/home', { replace: true });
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
			unsubscribe();
			if (toastTimer) clearTimeout(toastTimer);
			if (removeBackListener) removeBackListener();
		};
	});
</script>

{#if isCheckingAuth}
	<div
		class="flex h-dvh w-full items-center justify-center bg-[#f8f5fb] text-zinc-900 dark:bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] dark:text-white"
	>
		<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
	</div>
{:else}
	<div
		class="relative flex min-h-dvh w-full flex-col overflow-x-hidden bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
	>
		{#if toastMsg}
			<div
				class="pointer-events-none fixed top-[max(1rem,calc(env(safe-area-inset-top)+0.75rem))] left-1/2 z-[95] -translate-x-1/2 rounded-full border border-pink-300/35 bg-[#230613]/95 px-4 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-xl backdrop-blur-xl"
			>
				{toastMsg}
			</div>
		{/if}

		{#if !showCarRace}
			<!-- Sticky Top Header -->
			<header
				class="sticky top-0 z-30 border-b border-pink-200/70 bg-white/95 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#220512]/92"
			>
				<div class="mx-auto flex w-full max-w-[480px] items-center gap-2">
					<Gamepad2 class="h-5 w-5 text-[#ff2e93]" strokeWidth={2.4} />
					<h1 class="text-[17px] font-extrabold tracking-tight text-zinc-900 dark:text-white">
						Games
					</h1>
				</div>
			</header>

			<!-- Games Icon Grid -->
			<main
				class="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-4 pt-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))]"
			>
				{#if gamesList.length === 0}
					<div
						class="mt-10 flex flex-col items-center justify-center rounded-3xl border border-dashed border-pink-200 bg-white/95 px-6 py-14 text-center shadow-xs dark:border-pink-300/20 dark:bg-[#230613]/85"
					>
						<div
							class="flex h-14 w-14 items-center justify-center rounded-2xl bg-pink-100 text-[#ff2e93] dark:bg-[#ff2e93]/18 dark:text-[#ff6bb5]"
						>
							<Gamepad2 class="h-7 w-7" />
						</div>
						<p class="mt-4 text-sm font-extrabold text-zinc-900 dark:text-white">
							No games available right now
						</p>
						<p class="mt-1 max-w-[230px] text-xs text-zinc-500 dark:text-pink-200/60">
							Check back soon for exciting live games.
						</p>
					</div>
				{:else}
					<div class="grid grid-cols-3 gap-3">
						{#each gamesList as game (game.id)}
							<button
								type="button"
								onclick={() => openGame(game.id)}
								class="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-pink-200/80 bg-white/95 px-3 py-4 text-center shadow-[0_8px_22px_rgba(255,46,147,0.08)] transition hover:border-amber-300/80 active:scale-95 dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_10px_26px_rgba(0,0,0,0.45)]"
							>
								<div
									class="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500/15 via-pink-500/12 to-amber-400/20 p-2.5 ring-1 ring-amber-300/40 dark:from-fuchsia-500/25 dark:to-purple-700/30"
								>
									<img
										src={game.icon}
										alt={game.name}
										draggable="false"
										class="h-full w-full object-contain drop-shadow"
									/>
								</div>
								<span class="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
									{game.name}
								</span>
							</button>
						{/each}
					</div>
				{/if}
			</main>

			<BottomNav />
		{/if}

		<!-- Standalone Vibe Race Bottom Sheet (Upper area stays clean & blank when open) -->
		<VibeRaceSheet
			bind:this={vibeRaceSheetRef}
			bind:open={showCarRace}
			roomId=""
			onToast={showToast}
		/>
	</div>
{/if}
