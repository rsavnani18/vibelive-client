<script lang="ts">
	import { goto } from '$app/navigation';
	import {
		ArrowLeft,
		Scale,
		ShieldAlert,
		Lock,
		Coins,
		Users,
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
	<title>Terms of Service • VibeLive</title>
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
			<h1 class="text-lg font-bold tracking-tight text-white">Terms of Service</h1>
			<p class="text-xs text-white/50">Effective: December 16, 2026</p>
		</div>
	</header>

	<main class="mx-auto max-w-2xl px-4 pt-5 space-y-4">
		<section class="rounded-3xl bg-white/[0.04] border border-white/10 p-5 backdrop-blur-md">
			<div class="flex items-center gap-2.5 text-pink-400 mb-2">
				<Scale class="h-5 w-5 shrink-0" />
				<h2 class="text-sm font-semibold uppercase tracking-wider">1. Agreement &amp; 18+ Eligibility</h2>
			</div>
			<p class="text-sm leading-relaxed text-white/80">
				Welcome to <span class="font-semibold text-white">VibeLive</span>. By creating an account,
				accessing our web application, or using our Android app, you agree to be bound by these
				Terms of Service. VibeLive is strictly an <span class="font-semibold text-pink-300">18+ community</span>.
				You confirm that you are at least 18 years of age and legally capable of entering into this
				agreement.
			</p>
		</section>

		<section class="rounded-3xl bg-white/[0.04] border border-white/10 p-5 backdrop-blur-md">
			<div class="flex items-center gap-2.5 text-pink-400 mb-2">
				<Lock class="h-5 w-5 shrink-0" />
				<h2 class="text-sm font-semibold uppercase tracking-wider">2. Account &amp; 6-Digit PIN Security</h2>
			</div>
			<ul class="space-y-2 text-sm leading-relaxed text-white/80 list-disc pl-5">
				<li>
					Each member is assigned a unique <span class="text-white font-medium">9-Digit User ID</span>
					protected by Google Authentication and a personal <span class="text-white font-medium">6-Digit Security PIN</span>.
				</li>
				<li>
					You are solely responsible for safeguarding your Security PIN and device access. Actions
					authorized with your PIN—including wallet exchanges and profile edits—are treated as
					authorized by you.
				</li>
				<li>
					Creating fake accounts, impersonating other users, or bypassing platform restrictions may
					result in permanent account suspension.
				</li>
			</ul>
		</section>

		<section class="rounded-3xl bg-white/[0.04] border border-white/10 p-5 backdrop-blur-md">
			<div class="flex items-center gap-2.5 text-amber-400 mb-2">
				<Coins class="h-5 w-5 shrink-0" />
				<h2 class="text-sm font-semibold uppercase tracking-wider">3. Diamonds, Beans &amp; Exchanges</h2>
			</div>
			<ul class="space-y-2 text-sm leading-relaxed text-white/80 list-disc pl-5">
				<li>
					<span class="text-white font-medium">Diamonds</span> and
					<span class="text-white font-medium">Beans</span> are virtual in-app items intended solely
					for social engagement, gifts, and interactive features within VibeLive.
				</li>
				<li>
					Eligible <span class="text-white font-medium">Beans</span> balances may be converted into
					<span class="text-white font-medium">Diamonds</span> using the in-app Exchange tool at the
					conversion rate displayed at the time of exchange.
				</li>
				<li>
					Virtual balances carry no independent monetary value outside the platform, cannot be
					sold or traded externally, and are non-refundable once consumed or exchanged.
				</li>
			</ul>
		</section>

		<section class="rounded-3xl bg-white/[0.04] border border-white/10 p-5 backdrop-blur-md">
			<div class="flex items-center gap-2.5 text-rose-400 mb-2">
				<ShieldAlert class="h-5 w-5 shrink-0" />
				<h2 class="text-sm font-semibold uppercase tracking-wider">4. Content &amp; Community Conduct</h2>
			</div>
			<p class="text-sm leading-relaxed text-white/80 mb-2.5">
				You retain ownership of the photos, posts, and messages you share, while granting VibeLive a
				non-exclusive license to host, process, and display that content within the service. The
				following are strictly prohibited:
			</p>
			<ul class="space-y-1.5 text-sm leading-relaxed text-white/80 list-disc pl-5">
				<li>Sexually explicit media, nudity, or non-consensual content.</li>
				<li>Harassment, hate speech, threats, bullying, or abusive voice room behavior.</li>
				<li>Scams, phishing links, unauthorized promotions, or automated spam.</li>
				<li>Any activity violating applicable laws of India, including the Information Technology Act, 2000.</li>
			</ul>
		</section>

		<section class="rounded-3xl bg-white/[0.04] border border-white/10 p-5 backdrop-blur-md">
			<div class="flex items-center gap-2.5 text-pink-400 mb-2">
				<Users class="h-5 w-5 shrink-0" />
				<h2 class="text-sm font-semibold uppercase tracking-wider">5. Moderation &amp; Governing Law</h2>
			</div>
			<p class="text-sm leading-relaxed text-white/80">
				We reserve the right to remove violating posts, restrict voice room access, or terminate
				accounts that breach these terms without prior notice. The service is provided on an
				"as-is" basis and is governed by the laws of India.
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
				href="/legal/privacy"
				class="text-xs font-medium text-pink-300/90 underline underline-offset-4 hover:text-pink-200"
			>
				Read our Privacy Policy
			</a>
		</div>
	</main>
</div>
