<script lang="ts">
	import { loadPartyEmojiData } from '#lib/partyEmojis';
	import type { AnimationItem } from 'lottie-web';

	let {
		emojiId,
		loop = true,
		pauseWhenOffscreen = false,
		class: className = 'h-full w-full'
	}: {
		emojiId: string;
		loop?: boolean;
		pauseWhenOffscreen?: boolean;
		class?: string;
	} = $props();

	let containerEl = $state<HTMLDivElement | null>(null);
	let loaded = $state(false);

	$effect(() => {
		const id = emojiId;
		const el = containerEl;
		const shouldLoop = loop;
		const useObserver = pauseWhenOffscreen;

		if (!id || !el) return;

		let anim: AnimationItem | null = null;
		let observer: IntersectionObserver | null = null;
		let cancelled = false;
		loaded = false;

		(async () => {
			const [lottieMod, animationData] = await Promise.all([
				import('lottie-web'),
				loadPartyEmojiData(id)
			]);
			if (cancelled || !el || !animationData) return;

			const lottie = lottieMod.default ?? lottieMod;
			el.innerHTML = '';

			anim = lottie.loadAnimation({
				container: el,
				renderer: 'svg',
				loop: shouldLoop,
				autoplay: !useObserver,
				animationData,
				rendererSettings: {
					preserveAspectRatio: 'xMidYMid meet',
					progressiveLoad: true
				}
			});
			loaded = true;

			if (useObserver && typeof IntersectionObserver !== 'undefined') {
				observer = new IntersectionObserver(
					(entries) => {
						if (!anim) return;
						const visible = entries.some((entry) => entry.isIntersecting);
						if (visible) {
							anim.play();
						} else {
							anim.pause();
						}
					},
					{ threshold: 0.1 }
				);
				observer.observe(el);
			} else {
				anim.play();
			}
		})();

		return () => {
			cancelled = true;
			observer?.disconnect();
			observer = null;
			if (anim) {
				try {
					anim.destroy();
				} catch {
					// Ignore
				}
				anim = null;
			}
		};
	});
</script>

<div class="relative flex items-center justify-center {className}">
	<div bind:this={containerEl} class="h-full w-full"></div>
	{#if !loaded}
		<div class="pointer-events-none absolute inset-2 animate-pulse rounded-full bg-white/10"></div>
	{/if}
</div>
