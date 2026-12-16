<script lang="ts">
	import { goto } from '$app/navigation';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { Gift, Trophy } from '@lucide/svelte';

	async function navigate(href: string) {
		try {
			await Haptics.impact({ style: ImpactStyle.Light });
		} catch {
			// Browser fallback
		}
		await goto(href);
	}
</script>

<section class="grid grid-cols-2 gap-3">
	<!-- Daily Rewards -->
	<button
		type="button"
		onclick={() => navigate('/profile/daily-rewards')}
		class="flex items-center gap-3 rounded-[22px] border border-pink-200/70 bg-white/95 p-3.5 text-left shadow-[0_10px_28px_rgba(255,46,147,0.08)] backdrop-blur-xl transition active:scale-[0.97] dark:border-pink-300/20 dark:bg-[#230613]/90 dark:shadow-[0_16px_40px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.08)]"
	>
		<div
			class="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ff2e93]/20 to-rose-500/15 text-[#ff2e93] dark:text-[#ff5ca8]"
		>
			<Gift class="h-5 w-5" />
		</div>
		<div class="min-w-0">
			<p class="truncate text-xs font-extrabold text-zinc-900 dark:text-white">Daily Rewards</p>
			<p class="mt-0.5 truncate text-[10px] font-medium text-zinc-500 dark:text-pink-200/55">
				Check-in perks
			</p>
		</div>
	</button>

	<!-- My Level -->
	<button
		type="button"
		onclick={() => navigate('/profile/my-level')}
		class="flex items-center gap-3 rounded-[22px] border border-pink-200/70 bg-white/95 p-3.5 text-left shadow-[0_10px_28px_rgba(255,46,147,0.08)] backdrop-blur-xl transition active:scale-[0.97] dark:border-pink-300/20 dark:bg-[#230613]/90 dark:shadow-[0_16px_40px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.08)]"
	>
		<div
			class="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500/20 to-orange-500/15 text-amber-500 dark:text-amber-300"
		>
			<Trophy class="h-5 w-5" />
		</div>
		<div class="min-w-0">
			<p class="truncate text-xs font-extrabold text-zinc-900 dark:text-white">My Level</p>
			<p class="mt-0.5 truncate text-[10px] font-medium text-zinc-500 dark:text-pink-200/55">
				Rich &amp; Charm
			</p>
		</div>
	</button>
</section>
