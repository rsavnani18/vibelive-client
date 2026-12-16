<script lang="ts">
	import { goto } from '$app/navigation';
	import {
		ArrowLeft,
		ShieldCheck,
		Database,
		Smartphone,
		Server,
		Trash2,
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
	<title>Privacy Policy • VibeLive</title>
</svelte:head>

<div
	class="min-h-screen bg-gradient-to-b from-[#240717] via-[#130209] to-[#0b0106] text-white pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]"
>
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
			<h1 class="text-lg font-bold tracking-tight text-white">Privacy Policy</h1>
			<p class="text-xs text-white/50">Effective: December 16, 2026</p>
		</div>
	</header>

	<main class="mx-auto max-w-2xl px-4 pt-5 space-y-4">
		<section class="rounded-3xl bg-white/[0.04] border border-white/10 p-5 backdrop-blur-md">
			<div class="flex items-center gap-2.5 text-pink-400 mb-2">
				<ShieldCheck class="h-5 w-5 shrink-0" />
				<h2 class="text-sm font-semibold uppercase tracking-wider">1. Our Privacy Commitment</h2>
			</div>
			<p class="text-sm leading-relaxed text-white/80">
				Your privacy matters on <span class="font-semibold text-white">VibeLive</span>. This Privacy
				Policy explains what information we collect, how we use it to run social feeds, live
				voice rooms, direct messages, and virtual wallets, and the controls available to you.
				We do <span class="font-semibold text-pink-300">not</span> sell your personal data to third
				parties.
			</p>
		</section>

		<section class="rounded-3xl bg-white/[0.04] border border-white/10 p-5 backdrop-blur-md">
			<div class="flex items-center gap-2.5 text-pink-400 mb-2">
				<Database class="h-5 w-5 shrink-0" />
				<h2 class="text-sm font-semibold uppercase tracking-wider">2. Information We Collect</h2>
			</div>
			<ul class="space-y-2 text-sm leading-relaxed text-white/80 list-disc pl-5">
				<li>
					<span class="text-white font-medium">Account &amp; Profile Details:</span> Name, email address,
					profile photo, generated 9-Digit User ID, bio, and a cryptographically hashed 6-Digit
					Security PIN.
				</li>
				<li>
					<span class="text-white font-medium">Social &amp; Wallet Activity:</span> Posts, captions,
					comments, likes, follow lists, direct messages, and Diamonds/Beans ledger history.
				</li>
				<li>
					<span class="text-white font-medium">Technical Diagnostics:</span> Basic device type, app
					version, and authentication tokens required to keep your session secure.
				</li>
			</ul>
		</section>

		<section class="rounded-3xl bg-white/[0.04] border border-white/10 p-5 backdrop-blur-md">
			<div class="flex items-center gap-2.5 text-pink-400 mb-2">
				<Smartphone class="h-5 w-5 shrink-0" />
				<h2 class="text-sm font-semibold uppercase tracking-wider">3. App Permissions (Optional)</h2>
			</div>
			<p class="text-sm leading-relaxed text-white/80 mb-2.5">
				On Android, permissions are requested only when you actively use the corresponding feature:
			</p>
			<ul class="space-y-1.5 text-sm leading-relaxed text-white/80 list-disc pl-5">
				<li>
					<span class="text-white font-medium">Camera &amp; Photos:</span> Used only when capturing or
					selecting an avatar or feed post image.
				</li>
				<li>
					<span class="text-white font-medium">Microphone:</span> Used only when speaking inside live
					audio rooms.
				</li>
				<li>
					<span class="text-white font-medium">Location:</span> Optional; used only if you choose
					to display your city or region on your profile.
				</li>
			</ul>
		</section>

		<section class="rounded-3xl bg-white/[0.04] border border-white/10 p-5 backdrop-blur-md">
			<div class="flex items-center gap-2.5 text-pink-400 mb-2">
				<Server class="h-5 w-5 shrink-0" />
				<h2 class="text-sm font-semibold uppercase tracking-wider">4. Trusted Service Infrastructure</h2>
			</div>
			<p class="text-sm leading-relaxed text-white/80 mb-2.5">
				To deliver real-time communication and media storage securely, VibeLive relies on:
			</p>
			<ul class="space-y-1.5 text-sm leading-relaxed text-white/80 list-disc pl-5">
				<li>
					<span class="text-white font-medium">Google Firebase:</span> Authentication, database
					storage, and real-time session sync.
				</li>
				<li>
					<span class="text-white font-medium">ImageKit:</span> Secure image delivery and media
					optimization for avatars and posts.
				</li>
				<li>
					<span class="text-white font-medium">ZegoCloud:</span> Real-time audio streaming inside
					voice rooms.
				</li>
			</ul>
		</section>

		<section class="rounded-3xl bg-white/[0.04] border border-white/10 p-5 backdrop-blur-md">
			<div class="flex items-center gap-2.5 text-pink-400 mb-2">
				<Trash2 class="h-5 w-5 shrink-0" />
				<h2 class="text-sm font-semibold uppercase tracking-wider">5. Security &amp; Your Data Rights</h2>
			</div>
			<p class="text-sm leading-relaxed text-white/80">
				All network traffic is encrypted over HTTPS, and Security PINs are never stored in plain
				text. In line with applicable Indian data protection standards (including the Digital
				Personal Data Protection Act, 2023), you may review, update, or request deletion of your
				profile and personal data through the in-app Settings or by reaching out to the developer.
			</p>
		</section>

		<section class="rounded-3xl bg-white/[0.03] border border-white/10 p-5 text-sm text-white/70 space-y-2">
			<p class="text-xs font-semibold uppercase tracking-wider text-white/50">Platform &amp; Developer</p>
			<p>
				Maintained by <span class="text-white font-medium">CODEVIX</span> (<span class="text-pink-300">codevix.in</span>)
			</p>
			<a
				href="https://github.com/rsavnani18"
				target="_blank"
				rel="noopener noreferrer"
				class="inline-flex items-center gap-1.5 text-pink-400 hover:text-pink-300 font-medium"
			>
				<span>GitHub: rsavnani18</span>
				<ExternalLink class="h-3.5 w-3.5" />
			</a>
		</section>

		<div class="pt-1 pb-4 text-center">
			<a
				href="/legal/terms"
				class="text-xs font-medium text-pink-300/90 underline underline-offset-4 hover:text-pink-200"
			>
				Read our Terms of Service
			</a>
		</div>
	</main>
</div>
