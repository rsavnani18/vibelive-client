<script lang="ts">
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import { Loader2, X } from '@lucide/svelte';

	let {
		open = $bindable(false),
		title = '',
		subtitle = '',
		initialValue = '',
		placeholder = '',
		maxLength = 20,
		minLength = 2,
		multiline = false,
		onSave
	}: {
		open?: boolean;
		title?: string;
		subtitle?: string;
		initialValue?: string;
		placeholder?: string;
		maxLength?: number;
		minLength?: number;
		multiline?: boolean;
		onSave: (value: string) => Promise<void>;
	} = $props();

	let value = $state('');
	let isSaving = $state(false);
	let errorMsg = $state('');

	$effect(() => {
		if (open) {
			value = initialValue;
			errorMsg = '';
		}
	});

	let charCount = $derived(Array.from(value.trim()).length);

	async function handleSubmit() {
		if (isSaving) return;
		errorMsg = '';

		const trimmed = value.trim();
		const len = Array.from(trimmed).length;

		if (len < minLength) {
			errorMsg = `Minimum ${minLength} characters required.`;
			try {
				await Haptics.notification({ type: NotificationType.Error });
			} catch {}
			return;
		}
		if (len > maxLength) {
			errorMsg = `Maximum ${maxLength} characters allowed.`;
			return;
		}

		isSaving = true;
		try {
			await Haptics.impact({ style: ImpactStyle.Medium });
		} catch {}

		try {
			await onSave(trimmed);
			open = false;
		} catch (err: unknown) {
			errorMsg = err instanceof Error ? err.message : 'Unable to save changes.';
		} finally {
			isSaving = false;
		}
	}
</script>

{#if open}
	<div
		role="dialog"
		aria-modal="true"
		class="fixed inset-0 z-[100] flex items-center justify-center p-5 select-none"
	>
		<button
			type="button"
			aria-label="Close dialog"
			disabled={isSaving}
			onclick={() => (open = false)}
			class="absolute inset-0 bg-black/65 backdrop-blur-md"
		></button>

		<div
			class="relative z-10 w-full max-w-[360px] rounded-[28px] border border-pink-200/80 bg-white p-5 text-zinc-900 shadow-2xl dark:border-pink-400/25 dark:bg-[#230613] dark:text-white"
		>
			<div class="flex items-center justify-between">
				<h3 class="text-base font-extrabold">{title}</h3>
				<button
					type="button"
					disabled={isSaving}
					onclick={() => (open = false)}
					class="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-white/10 dark:text-pink-200"
				>
					<X class="h-4 w-4" />
				</button>
			</div>

			{#if subtitle}
				<p class="mt-1 text-[11px] leading-relaxed text-zinc-500 dark:text-pink-200/60">
					{subtitle}
				</p>
			{/if}

			<div class="mt-4">
				{#if multiline}
					<textarea
						rows="4"
						maxlength={maxLength}
						{placeholder}
						bind:value
						disabled={isSaving}
						class="w-full resize-none rounded-2xl border border-pink-200 bg-pink-50/40 px-3.5 py-3 text-sm text-zinc-900 outline-none focus:border-[#ff2e93] dark:border-pink-300/20 dark:bg-[#360b1e]/85 dark:text-white"
					></textarea>
				{:else}
					<input
						type="text"
						maxlength={maxLength}
						{placeholder}
						bind:value
						disabled={isSaving}
						class="h-12 w-full rounded-2xl border border-pink-200 bg-pink-50/40 px-3.5 text-sm font-semibold text-zinc-900 outline-none focus:border-[#ff2e93] dark:border-pink-300/20 dark:bg-[#360b1e]/85 dark:text-white"
					/>
				{/if}

				<div class="mt-1.5 flex items-center justify-between px-1">
					<span class="text-[11px] text-rose-500 dark:text-rose-300">{errorMsg}</span>
					<span class="font-mono text-[11px] text-zinc-400 dark:text-pink-200/50">
						{charCount}/{maxLength}
					</span>
				</div>
			</div>

			<div class="mt-5 grid grid-cols-2 gap-3">
				<button
					type="button"
					disabled={isSaving}
					onclick={() => (open = false)}
					class="h-11 rounded-2xl border border-zinc-200 bg-zinc-100 text-xs font-bold text-zinc-700 dark:border-pink-300/20 dark:bg-[#360b1e] dark:text-pink-100"
				>
					Cancel
				</button>
				<button
					type="button"
					disabled={isSaving}
					onclick={handleSubmit}
					class="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] text-xs font-bold text-white shadow-[0_8px_22px_rgba(255,46,147,0.4)] disabled:opacity-60"
				>
					{#if isSaving}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Saving...</span>
					{:else}
						<span>Save</span>
					{/if}
				</button>
			</div>
		</div>
	</div>
{/if}
