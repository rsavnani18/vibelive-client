<script lang="ts">
	import { goto } from '$app/navigation';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';

	let {
		friendsCount = 0,
		followingCount = 0,
		followerCount = 0
	}: {
		friendsCount?: number;
		followingCount?: number;
		followerCount?: number;
	} = $props();

	function formatCount(value: number): string {
		if (!value) return '0';
		return new Intl.NumberFormat('en-US', {
			notation: 'compact',
			maximumFractionDigits: 1
		}).format(value);
	}

	async function navigate(href: string) {
		try {
			await Haptics.impact({ style: ImpactStyle.Light });
		} catch {
			// Browser fallback
		}
		await goto(href);
	}

	let stats = $derived([
		{ label: 'Friends', count: friendsCount, href: '/profile/my-mutual-friends' },
		{ label: 'Following', count: followingCount, href: '/profile/my-followings' },
		{ label: 'Followers', count: followerCount, href: '/profile/my-followers' }
	]);
</script>

<section
	class="grid grid-cols-3 divide-x divide-pink-200/70 rounded-[24px] border border-pink-200/70 bg-white/95 py-3.5 shadow-[0_10px_28px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:divide-pink-300/15 dark:border-pink-300/20 dark:bg-[#230613]/90 dark:shadow-[0_16px_40px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.08)]"
>
	{#each stats as item (item.href)}
		<button
			type="button"
			onclick={() => navigate(item.href)}
			class="flex flex-col items-center justify-center px-2 py-0.5 transition active:scale-95"
		>
			<span class="text-lg font-extrabold tracking-tight text-zinc-900 dark:text-white">
				{formatCount(item.count)}
			</span>
			<span class="mt-0.5 text-[11px] font-semibold text-zinc-500 dark:text-pink-200/65">
				{item.label}
			</span>
		</button>
	{/each}
</section>
