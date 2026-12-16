<script lang="ts">
	import { UserRound } from '@lucide/svelte';

	let {
		avatarUrl = '',
		username = 'User',
		size = 'lg',
		frameId = ''
	}: {
		avatarUrl?: string;
		username?: string;
		size?: 'sm' | 'md' | 'lg';
		frameId?: string;
	} = $props();

	const sizeMap = {
		sm: 'h-12 w-12',
		md: 'h-16 w-16',
		lg: 'h-[78px] w-[78px]'
	};
</script>

<div class="relative inline-flex shrink-0 items-center justify-center {sizeMap[size]}">
	<!-- Outer Frame Ring (Future dynamic/animated frame overlay hooks into frameId) -->
	<div
		data-frame={frameId || 'default'}
		class="h-full w-full rounded-full bg-gradient-to-tr from-amber-400 via-[#ff2e93] to-amber-300 p-[3px] shadow-[0_6px_20px_rgba(255,46,147,0.32)]"
	>
		<div
			class="h-full w-full overflow-hidden rounded-full border-2 border-white bg-pink-50 dark:border-[#230613] dark:bg-[#360b1e]"
		>
			{#if avatarUrl}
				<img
					src={avatarUrl}
					alt={username}
					draggable="false"
					class="h-full w-full rounded-full object-cover"
				/>
			{:else}
				<div class="flex h-full w-full items-center justify-center">
					<UserRound class="h-8 w-8 text-pink-400/75 dark:text-pink-200/70" />
				</div>
			{/if}
		</div>
	</div>
</div>
