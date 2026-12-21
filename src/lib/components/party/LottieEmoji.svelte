<script lang="ts">
	import { loadLottieModule, loadPartyEmojiData } from '#lib/partyEmojis';
	import type { AnimationItem } from 'lottie-web';

	let {
		emojiId,
		loop = true,
		staticPreview = false,
		class: className = 'h-full w-full'
	}: {
		emojiId: string;
		loop?: boolean;
		staticPreview?: boolean;
		class?: string;
	} = $props();

	let containerEl = $state<HTMLDivElement | null>(null);
	let loaded = $state(false);

	$effect(() => {
		const id = emojiId;
		const el = containerEl;
		const shouldLoop = loop;
		const isStatic = staticPreview;

		if (!id || !el) return;

		let anim: AnimationItem | null = null;
		let cancelled = false;
		loaded = false;

		(async () => {
			const [lottie, animationData] = await Promise.all([
				loadLottieModule(),
				loadPartyEmojiData(id)
			]);
			if (cancelled || !el || !animationData) return;

			el.innerHTML = '';

			anim = lottie.loadAnimation({
				container: el,
				renderer: 'svg',
				loop: isStatic ? false : shouldLoop,
				autoplay: !isStatic,
				animationData,
				rendererSettings: {
					preserveAspectRatio: 'xMidYMid meet',
					progressiveLoad: !isStatic
				}
			});

			if (isStatic) {
				const ip = typeof animationData.ip === 'number' ? animationData.ip : 0;
				const op = typeof animationData.op === 'number' ? animationData.op : 60;
				const previewFrame = Math.max(ip, Math.min(op - 1, Math.round(ip + (op - ip) * 0.4)));
				anim.goToAndStop(previewFrame, true);
			} else {
				anim.play();
			}

			loaded = true;
		})();

		return () => {
			cancelled = true;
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
