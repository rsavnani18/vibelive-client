<script lang="ts">
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth } from '#lib/firebase';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import { Loader2 } from '@lucide/svelte';

	let {
		hasMpin = false,
		enabled = false,
		onRequireSetup,
		onToggled
	}: {
		hasMpin?: boolean;
		enabled?: boolean;
		onRequireSetup: () => void;
		onToggled: (nextState: boolean) => void;
	} = $props();

	let isUpdating = $state(false);

	async function handleToggle() {
		if (isUpdating) return;

		if (!hasMpin) {
			try {
				await Haptics.impact({ style: ImpactStyle.Light });
			} catch {}
			onRequireSetup();
			return;
		}

		const currentUser = auth.currentUser;
		if (!currentUser) return;

		const nextState = !enabled;
		isUpdating = true;
		try {
			await Haptics.impact({ style: ImpactStyle.Light });
		} catch {}

		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(`${PUBLIC_API_BASE_URL}/user/mpin/toggle`, {
				method: 'PATCH',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({ enabled: nextState })
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				if (data?.code === 'MPIN_NOT_SET') {
					onRequireSetup();
					return;
				}
				throw new Error(data.error || 'Unable to update MPIN toggle.');
			}

			onToggled(Boolean(data.mpinEnabled));
			try {
				await Haptics.notification({ type: NotificationType.Success });
			} catch {}
		} catch {
			try {
				await Haptics.notification({ type: NotificationType.Error });
			} catch {}
		} finally {
			isUpdating = false;
		}
	}
</script>

<button
	type="button"
	role="switch"
	aria-checked={enabled && hasMpin}
	aria-label="Enable MPIN login"
	disabled={isUpdating}
	onclick={handleToggle}
	class="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 outline-none disabled:opacity-60 {enabled &&
	hasMpin
		? 'bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] shadow-[0_0_12px_rgba(255,46,147,0.45)]'
		: 'bg-zinc-300 dark:bg-white/15'}"
>
	<span
		class="flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-md transition-transform duration-200 {enabled &&
		hasMpin
			? 'translate-x-5'
			: 'translate-x-0'}"
	>
		{#if isUpdating}
			<Loader2 class="h-3.5 w-3.5 animate-spin text-[#ff2e93]" />
		{/if}
	</span>
</button>
