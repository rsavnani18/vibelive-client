<script lang="ts">
	import MpinToggle from '#lib/components/profile/settings/MpinToggle.svelte';
	import SetMpinDialog from '#lib/components/profile/settings/SetMpinDialog.svelte';
	import { Haptics, ImpactStyle } from '@capacitor/haptics';
	import { ChevronRight, KeyRound, Lock, Mail, ShieldCheck } from '@lucide/svelte';

	let {
		email = '',
		hasMpin = false,
		mpinEnabled = false,
		mpinUpdatedAt = null,
		onMpinConfigured,
		onMpinToggled
	}: {
		email?: string;
		hasMpin?: boolean;
		mpinEnabled?: boolean;
		mpinUpdatedAt?: string | null;
		onMpinConfigured: (updatedAt: string) => void;
		onMpinToggled: (enabled: boolean) => void;
	} = $props();

	let showMpinDialog = $state(false);
	let successNotice = $state('');

	function handleOpenMpinDialog() {
		successNotice = '';
		void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
		showMpinDialog = true;
	}
</script>

<section class="space-y-2">
	<h3
		class="px-1.5 text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/50"
	>
		Account &amp; Security
	</h3>

	{#if successNotice}
		<div
			class="rounded-2xl border border-emerald-400/35 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
		>
			{successNotice}
		</div>
	{/if}

	<div
		class="divide-y divide-pink-100 overflow-hidden rounded-[24px] border border-pink-200/70 bg-white/95 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:divide-pink-300/10 dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
	>
		<!-- 1. Email (Locked & Non-Clickable) -->
		<div class="flex items-center justify-between gap-3 px-4 py-3.5">
			<div class="flex shrink-0 items-center gap-2.5">
				<span
					class="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300"
				>
					<Mail class="h-4 w-4" />
				</span>
				<span class="text-sm font-semibold text-zinc-800 dark:text-pink-100/90">Email</span>
			</div>

			<div class="flex min-w-0 items-center gap-2">
				<span class="truncate text-xs font-semibold text-zinc-500 dark:text-pink-200/70">
					{email}
				</span>
				<Lock class="h-3.5 w-3.5 shrink-0 text-zinc-300 dark:text-pink-200/30" />
			</div>
		</div>

		<!-- 2. Set / Change MPIN (Always requires Email OTP verification) -->
		<button
			type="button"
			onclick={handleOpenMpinDialog}
			class="flex w-full cursor-pointer touch-manipulation items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
		>
			<div class="flex items-center gap-2.5">
				<span
					class="flex h-8 w-8 items-center justify-center rounded-xl bg-pink-500/12 text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff5ca8]"
				>
					<KeyRound class="h-4 w-4" />
				</span>
				<div>
					<span class="text-sm font-semibold text-zinc-800 dark:text-pink-100/90">
						{hasMpin ? 'Change MPIN' : 'Set MPIN'}
					</span>
					<p class="text-[11px] text-zinc-400 dark:text-pink-200/50">
						Email OTP verification required
					</p>
				</div>
			</div>

			<div class="flex items-center gap-1.5">
				<span
					class="rounded-full px-2.5 py-0.5 text-[11px] font-bold {hasMpin
						? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
						: 'bg-zinc-100 text-zinc-500 dark:bg-white/10 dark:text-pink-200/60'}"
				>
					{hasMpin ? 'Configured' : 'Not Set'}
				</span>
				<ChevronRight class="h-4 w-4 text-zinc-400 dark:text-pink-200/45" />
			</div>
		</button>

		<!-- 3. Enable MPIN Toggle -->
		<div class="flex items-center justify-between gap-3 px-4 py-3.5">
			<div class="flex items-center gap-2.5">
				<span
					class="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-500/12 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300"
				>
					<ShieldCheck class="h-4 w-4" />
				</span>
				<div>
					<p class="text-sm font-semibold text-zinc-800 dark:text-pink-100/90">Enable MPIN</p>
					<p class="text-[11px] text-zinc-400 dark:text-pink-200/50">
						Sign in quickly using User ID &amp; 6-digit PIN
					</p>
				</div>
			</div>

			<MpinToggle
				{hasMpin}
				enabled={mpinEnabled}
				onRequireSetup={handleOpenMpinDialog}
				onToggled={onMpinToggled}
			/>
		</div>
	</div>
</section>

<SetMpinDialog
	bind:open={showMpinDialog}
	{email}
	{hasMpin}
	onSuccess={(updatedAt) => {
		successNotice = 'Security PIN (MPIN) verified with OTP and updated.';
		onMpinConfigured(updatedAt);
	}}
/>
