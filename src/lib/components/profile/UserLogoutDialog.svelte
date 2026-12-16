<script lang="ts">
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { Loader2, LogOut, X } from '@lucide/svelte';

	let {
		open = $bindable(false),
		isLoggingOut = false,
		onConfirm
	}: {
		open?: boolean;
		isLoggingOut?: boolean;
		onConfirm: () => Promise<void> | void;
	} = $props();

	async function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		try {
			await Haptics.impact({ style });
		} catch {
			// Browser fallback
		}
	}

	function handleClose() {
		if (isLoggingOut) return;
		void tapHaptic(ImpactStyle.Light);
		open = false;
	}

	async function handleConfirm() {
		if (isLoggingOut) return;
		await tapHaptic(ImpactStyle.Medium);
		await onConfirm();
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') {
			handleClose();
		}
	}
</script>

<svelte:window onkeydown={handleKeyDown} />

{#if open}
	<div
		role="dialog"
		aria-modal="true"
		aria-labelledby="logout-dialog-title"
		class="fixed inset-0 z-[100] flex items-center justify-center p-5 select-none"
	>
		<!-- Blurred Backdrop -->
		<button
			type="button"
			aria-label="Close logout dialog"
			disabled={isLoggingOut}
			onclick={handleClose}
			class="animate-in fade-in absolute inset-0 bg-black/65 backdrop-blur-md duration-200"
		></button>

		<!-- Centered Dialog Card -->
		<div
			class="animate-in fade-in zoom-in-95 relative z-10 w-full max-w-[340px] overflow-hidden rounded-[28px] border border-pink-200/80 bg-white p-6 text-center text-zinc-900 shadow-[0_28px_70px_rgba(0,0,0,0.45)] duration-200 dark:border-pink-400/25 dark:bg-[#230613] dark:text-white dark:shadow-[0_28px_70px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)]"
		>
			<!-- Subtle Top Glow (Dark Mode) -->
			<div
				class="pointer-events-none absolute -top-12 left-1/2 hidden h-28 w-44 -translate-x-1/2 rounded-full bg-[#ff2e93]/25 blur-2xl dark:block"
			></div>

			<!-- Close Button -->
			<button
				type="button"
				onclick={handleClose}
				disabled={isLoggingOut}
				aria-label="Close"
				class="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 transition hover:bg-zinc-200 active:scale-90 disabled:opacity-40 dark:bg-white/10 dark:text-pink-200/80 dark:hover:bg-white/15"
			>
				<X class="h-4 w-4" />
			</button>

			<!-- Icon Badge -->
			<div
				class="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-500/15 to-[#ff2e93]/15 text-rose-500 shadow-[0_10px_25px_rgba(255,46,147,0.18)] dark:border-rose-400/30 dark:from-[#ff2e93]/25 dark:to-rose-500/15 dark:text-[#ff4da6]"
			>
				<LogOut class="h-6 w-6" />
			</div>

			<!-- Title & Description -->
			<h3
				id="logout-dialog-title"
				class="mt-4 text-lg font-extrabold tracking-tight text-zinc-900 dark:text-white"
			>
				Log out of VibeLive?
			</h3>
			<p class="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-pink-200/65">
				Your session will end and your account will appear offline until you sign in again.
			</p>

			<!-- Action Buttons -->
			<div class="mt-6 grid grid-cols-2 gap-3">
				<button
					type="button"
					onclick={handleClose}
					disabled={isLoggingOut}
					class="h-11 rounded-2xl border border-zinc-200 bg-zinc-100 text-xs font-bold text-zinc-700 transition hover:bg-zinc-200/80 active:scale-95 disabled:opacity-50 dark:border-pink-300/20 dark:bg-[#360b1e] dark:text-pink-100 dark:hover:bg-[#440e26]"
				>
					Cancel
				</button>

				<button
					type="button"
					onclick={handleConfirm}
					disabled={isLoggingOut}
					class="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#d81b6f] text-xs font-bold text-white shadow-[0_10px_24px_rgba(255,46,147,0.4)] transition hover:brightness-110 active:scale-95 disabled:opacity-70"
				>
					{#if isLoggingOut}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Logging out...</span>
					{:else}
						<span>Log Out</span>
					{/if}
				</button>
			</div>
		</div>
	</div>
{/if}
