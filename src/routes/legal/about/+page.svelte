<script lang="ts">
	import { goto } from '$app/navigation';
	import {
		ArrowLeft,
		Radio,
		Sparkles,
		MessageCircle,
		Coins,
		ShieldCheck,
		Code,
		Mail,
		ExternalLink
	} from '@lucide/svelte';

	function handleBack() {
		if (typeof window !== 'undefined' && window.history.length > 1) {
			window.history.back();
		} else {
			goto('/login');
		}
	}
</script>

<svelte:head>
	<title>About • VibeLive</title>
</svelte:head>

<div
	class="min-h-screen bg-gradient-to-b from-[#240717] via-[#130209] to-[#0b0106] text-white pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]"
>
	<!-- Sticky Top Bar -->
	<header
		class="sticky top-0 z-20 flex items-center gap-3 px-4 py-3 bg-[#17030d]/85 backdrop-blur-xl border-b border-white/10"
	>
		<button
			type="button"
			onclick={handleBack}
			aria-label="Go back"
			class="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/[0.06] border border-white/10 text-white/90 active:scale-95 transition"
		>
			<ArrowLeft class="h-5 w-5" />
		</button>
		<div class="flex-1 min-w-0">
			<h1 class="text-lg font-bold tracking-tight text-white">About VibeLive</h1>
			<p class="text-xs text-white/50">Platform Overview &amp; Credits</p>
		</div>
		<span
			class="rounded-full border border-pink-400/25 bg-pink-500/15 px-2.5 py-1 text-[11px] font-semibold text-pink-300"
		>
			v1.0.1
		</span>
	</header>

	<main class="mx-auto max-w-2xl px-4 pt-5 space-y-4">
		<!-- Hero Overview Card -->
		<section
			class="rounded-3xl bg-gradient-to-br from-pink-500/15 via-white/[0.04] to-transparent border border-pink-300/20 p-5 backdrop-blur-md"
		>
			<div class="flex items-center justify-between gap-3 mb-2.5">
				<div>
					<h2 class="text-xl font-extrabold tracking-tight text-white">
						Vibe<span class="text-pink-400">Live</span>
					</h2>
					<p class="text-xs font-medium text-pink-200/75">Where Every Voice Finds Its Vibe</p>
				</div>
				<span
					class="rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-white/80"
				>
					18+ Community
				</span>
			</div>
			<p class="text-sm leading-relaxed text-white/80">
				VibeLive is a real-time social and voice-room platform designed for meaningful audio
				conversations, social feeds, and direct connections. Built with a fast, distraction-free
				experience across Web and Android, VibeLive brings people together through live rooms and
				everyday moments.
			</p>
		</section>

		<!-- Core Features Grid -->
		<section class="rounded-3xl bg-white/[0.04] border border-white/10 p-5 backdrop-blur-md space-y-3.5">
			<h2 class="text-sm font-semibold uppercase tracking-wider text-pink-400">What You Can Do</h2>

			<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
				<div class="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5">
					<div class="flex items-center gap-2 text-pink-300 mb-1">
						<Radio class="h-4 w-4 shrink-0" />
						<h3 class="text-sm font-semibold text-white">Live Voice Rooms</h3>
					</div>
					<p class="text-xs leading-relaxed text-white/70">
						Join or host real-time audio rooms with low-latency voice streaming and interactive
						room controls.
					</p>
				</div>

				<div class="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5">
					<div class="flex items-center gap-2 text-violet-300 mb-1">
						<Sparkles class="h-4 w-4 shrink-0" />
						<h3 class="text-sm font-semibold text-white">Public Feeds &amp; Posts</h3>
					</div>
					<p class="text-xs leading-relaxed text-white/70">
						Share photo moments, discover creators, and engage through likes, comments, and
						follows.
					</p>
				</div>

				<div class="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5">
					<div class="flex items-center gap-2 text-sky-300 mb-1">
						<MessageCircle class="h-4 w-4 shrink-0" />
						<h3 class="text-sm font-semibold text-white">Direct Messages</h3>
					</div>
					<p class="text-xs leading-relaxed text-white/70">
						Stay connected privately with friends and community members through 1-to-1 chats.
					</p>
				</div>

				<div class="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5">
					<div class="flex items-center gap-2 text-amber-300 mb-1">
						<Coins class="h-4 w-4 shrink-0" />
						<h3 class="text-sm font-semibold text-white">Diamonds &amp; Beans</h3>
					</div>
					<p class="text-xs leading-relaxed text-white/70">
						Track wallet activity with complete ledger transparency and instant Beans-to-Diamonds
						exchanges.
					</p>
				</div>
			</div>
		</section>

		<!-- Security & Identity -->
		<section class="rounded-3xl bg-white/[0.04] border border-white/10 p-5 backdrop-blur-md">
			<div class="flex items-center gap-2.5 text-emerald-400 mb-2">
				<ShieldCheck class="h-5 w-5 shrink-0" />
				<h2 class="text-sm font-semibold uppercase tracking-wider">Identity &amp; Account Safety</h2>
			</div>
			<p class="text-sm leading-relaxed text-white/80">
				Every member receives a unique <span class="text-white font-medium">9-Digit User ID</span>
				backed by Google Authentication and a personal
				<span class="text-white font-medium">6-Digit Security PIN</span> to help keep profile
				changes, sessions, and wallet transactions secure.
			</p>
		</section>

		<!-- Developer & Reference -->
		<section class="rounded-3xl bg-white/[0.03] border border-white/10 p-5 text-sm text-white/75 space-y-3">
			<div class="flex items-center gap-2 text-pink-400">
				<Code class="h-4 w-4 shrink-0" />
				<h2 class="text-xs font-semibold uppercase tracking-wider">Developer &amp; Support</h2>
			</div>

			<div class="space-y-1.5 text-sm">
				<p>
					Developed &amp; maintained by
					<span class="font-semibold text-white">CODEVIX</span>
					(<span class="text-pink-300">codevix.in</span>)
				</p>

				<div class="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
					<a
						href="https://github.com/rsavnani18"
						target="_blank"
						rel="noopener noreferrer"
						class="inline-flex items-center gap-1.5 text-pink-400 hover:text-pink-300 font-medium"
					>
						<span>GitHub: rsavnani18</span>
						<ExternalLink class="h-3.5 w-3.5" />
					</a>

					<a
						href="mailto:codevix26@gmail.com?subject=Regarding%20VibeLive"
						class="inline-flex items-center gap-1.5 text-white/80 hover:text-white font-medium"
					>
						<Mail class="h-3.5 w-3.5 text-pink-400" />
						<span>codevix26@gmail.com</span>
					</a>
				</div>
			</div>
		</section>

		<!-- Legal Cross Links -->
		<div class="pt-1 pb-4 flex items-center justify-center gap-4 text-xs font-medium">
			<a
				href="/legal/terms"
				class="text-pink-300/90 underline underline-offset-4 hover:text-pink-200"
			>
				Terms of Service
			</a>
			<span class="text-white/25">•</span>
			<a
				href="/legal/privacy"
				class="text-pink-300/90 underline underline-offset-4 hover:text-pink-200"
			>
				Privacy Policy
			</a>
		</div>
	</main>
</div>
