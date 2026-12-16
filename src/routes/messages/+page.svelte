<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { auth } from '#lib/firebase';
	import { onAuthStateChanged } from 'firebase/auth';
	import BottomNav from '#lib/components/layout/BottomNav.svelte';
	import { Loader2, MessageCircle } from '@lucide/svelte';

	let isCheckingAuth = $state(true);

	onMount(() => {
		const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
			unsubscribe();
			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}
			isCheckingAuth = false;
		});

		return () => unsubscribe();
	});
</script>

{#if isCheckingAuth}
	<div
		class="flex min-h-dvh w-full items-center justify-center bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] text-white"
	>
		<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
	</div>
{:else}
	<div
		class="relative flex min-h-dvh w-full flex-col overflow-x-hidden overscroll-none bg-[radial-gradient(circle_at_50%_14%,#5b1030_0%,#2d0717_48%,#130209_100%)] px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-28 text-white select-none"
	>
		<div
			class="pointer-events-none absolute top-20 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-[#ff2e93]/18 blur-[75px]"
		></div>

		<!-- Top Bar -->
		<header class="relative z-10 flex items-center justify-between">
			<span class="text-xl font-black tracking-tight">
				<span class="text-white">Vibe</span><span
					class="bg-gradient-to-r from-[#ff2e93] to-[#ff85c8] bg-clip-text text-transparent"
					>Live</span
				>
			</span>
			<span
				class="rounded-full border border-pink-400/20 bg-pink-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-pink-200 uppercase"
			>
				Messages
			</span>
		</header>

		<!-- Main Content -->
		<main class="relative z-10 mx-auto my-auto flex w-full max-w-[380px] flex-col items-center">
			<div
				class="flex w-full flex-col items-center rounded-[28px] border border-pink-300/20 bg-[#230613]/90 p-8 text-center shadow-[0_24px_60px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-2xl"
			>
				<div
					class="flex h-16 w-16 items-center justify-center rounded-2xl border border-pink-400/25 bg-gradient-to-br from-[#ff2e93]/25 to-[#d81b6f]/10 text-[#ff4da6] shadow-[0_0_25px_rgba(255,46,147,0.28)]"
				>
					<MessageCircle class="h-8 w-8" />
				</div>

				<h2 class="mt-5 text-2xl font-extrabold tracking-tight text-white">Welcome to Messages</h2>
				<p class="mt-2 text-xs leading-relaxed text-pink-200/65">
					Your direct chats, room invites, and system notifications will show up here.
				</p>
			</div>
		</main>
	</div>

	<BottomNav />
{/if}
