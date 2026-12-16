<script lang="ts">
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth } from '#lib/firebase';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import { KeyRound, Loader2, MailCheck, ShieldCheck, X } from '@lucide/svelte';

	let {
		open = $bindable(false),
		email = '',
		hasMpin = false,
		onSuccess
	}: {
		open?: boolean;
		email?: string;
		hasMpin?: boolean;
		onSuccess: (updatedAt: string) => void;
	} = $props();

	let step = $state<'request' | 'verify'>('request');
	let otp = $state('');
	let newMpin = $state('');
	let isSendingOtp = $state(false);
	let isConfirming = $state(false);
	let resendCooldown = $state(0);
	let errorMsg = $state('');
	let infoMsg = $state('');

	$effect(() => {
		if (open) {
			step = 'request';
			otp = '';
			newMpin = '';
			errorMsg = '';
			infoMsg = '';
		}
	});

	$effect(() => {
		if (resendCooldown <= 0) return;
		const timer = setInterval(() => {
			if (resendCooldown > 0) resendCooldown -= 1;
		}, 1000);
		return () => clearInterval(timer);
	});

	async function handleSendOtp() {
		if (isSendingOtp || resendCooldown > 0) return;
		const currentUser = auth.currentUser;
		if (!currentUser) return;

		isSendingOtp = true;
		errorMsg = '';
		infoMsg = '';

		void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});

		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(`${PUBLIC_API_BASE_URL}/user/mpin/request-otp`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				}
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Failed to send verification code.');
			}

			step = 'verify';
			resendCooldown = 60;
			infoMsg = `6-digit code sent to ${email}`;
			void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
		} catch (err: unknown) {
			void Haptics.notification({ type: NotificationType.Error }).catch(() => {});
			errorMsg = err instanceof Error ? err.message : 'Unable to send OTP.';
		} finally {
			isSendingOtp = false;
		}
	}

	async function handleConfirmMpin() {
		if (isConfirming) return;
		errorMsg = '';

		const cleanOtp = otp.replace(/\D/g, '').slice(0, 6);
		const cleanPin = newMpin.replace(/\D/g, '').slice(0, 6);

		if (cleanOtp.length !== 6) {
			errorMsg = 'Please enter the 6-digit code sent to your email.';
			return;
		}
		if (cleanPin.length !== 6) {
			errorMsg = 'Please enter a valid 6-digit numeric MPIN.';
			return;
		}

		const currentUser = auth.currentUser;
		if (!currentUser) return;

		isConfirming = true;
		void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});

		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(`${PUBLIC_API_BASE_URL}/user/mpin/confirm`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({
					otp: cleanOtp,
					mpin: cleanPin
				})
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Verification failed.');
			}

			void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
			open = false;
			onSuccess(data.mpinUpdatedAt || new Date().toISOString());
		} catch (err: unknown) {
			void Haptics.notification({ type: NotificationType.Error }).catch(() => {});
			errorMsg = err instanceof Error ? err.message : 'Failed to update MPIN.';
		} finally {
			isConfirming = false;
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
			aria-label="Close MPIN dialog"
			disabled={isSendingOtp || isConfirming}
			onclick={() => (open = false)}
			class="absolute inset-0 bg-black/70 backdrop-blur-md"
		></button>

		<div
			class="relative z-10 w-full max-w-[360px] rounded-[28px] border border-pink-200/80 bg-white p-6 text-zinc-900 shadow-2xl dark:border-pink-400/25 dark:bg-[#230613] dark:text-white"
		>
			<button
				type="button"
				disabled={isSendingOtp || isConfirming}
				onclick={() => (open = false)}
				aria-label="Close"
				class="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-white/10 dark:text-pink-200"
			>
				<X class="h-4 w-4" />
			</button>

			<div
				class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ff2e93]/15 text-[#ff2e93] dark:text-[#ff5ca8]"
			>
				<KeyRound class="h-6 w-6" />
			</div>

			<h3 class="mt-3.5 text-center text-base font-extrabold">
				{hasMpin ? 'Change Security PIN (MPIN)' : 'Set Security PIN (MPIN)'}
			</h3>
			<p class="mt-1 text-center text-xs leading-relaxed text-zinc-500 dark:text-pink-200/65">
				Verify your registered email with a 6-digit OTP to set or change your MPIN.
			</p>

			{#if step === 'request'}
				<div
					class="mt-4 rounded-2xl border border-pink-100 bg-pink-50/50 p-3.5 dark:border-pink-300/15 dark:bg-[#360b1e]/75"
				>
					<p
						class="text-[10px] font-bold tracking-wider text-zinc-400 uppercase dark:text-pink-200/50"
					>
						Verification Email
					</p>
					<p class="mt-0.5 truncate text-sm font-bold text-zinc-800 dark:text-white">
						{email}
					</p>
				</div>

				{#if errorMsg}
					<p class="mt-3 text-center text-xs font-medium text-rose-500 dark:text-rose-300">
						{errorMsg}
					</p>
				{/if}

				<button
					type="button"
					disabled={isSendingOtp}
					onclick={handleSendOtp}
					class="mt-5 inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#d81b6f] text-xs font-bold tracking-wider text-white uppercase shadow-[0_10px_24px_rgba(255,46,147,0.4)] active:scale-95 disabled:opacity-60"
				>
					{#if isSendingOtp}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Sending Code...</span>
					{:else}
						<MailCheck class="h-4 w-4" />
						<span>Send Email OTP</span>
					{/if}
				</button>
			{:else}
				<div class="mt-4 space-y-3.5">
					{#if infoMsg}
						<p
							class="rounded-xl bg-emerald-500/12 px-3 py-2 text-center text-[11px] font-semibold text-emerald-600 dark:text-emerald-300"
						>
							{infoMsg}
						</p>
					{/if}

					<div>
						<div class="mb-1 flex items-center justify-between px-1">
							<label
								for="mpin-otp-input"
								class="text-[11px] font-bold tracking-wider text-zinc-500 uppercase dark:text-pink-200/70"
							>
								Email OTP
							</label>
							<button
								type="button"
								disabled={resendCooldown > 0 || isSendingOtp}
								onclick={handleSendOtp}
								class="cursor-pointer text-[11px] font-bold text-[#ff2e93] disabled:opacity-50"
							>
								{resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend OTP'}
							</button>
						</div>
						<input
							id="mpin-otp-input"
							type="tel"
							inputmode="numeric"
							maxlength={6}
							autocomplete="off"
							placeholder="000000"
							value={otp}
							oninput={(e) => {
								const t = e.currentTarget as HTMLInputElement;
								otp = t.value.replace(/\D/g, '').slice(0, 6);
								t.value = otp;
								errorMsg = '';
							}}
							class="h-12 w-full rounded-2xl border border-pink-200 bg-pink-50/40 text-center font-mono text-lg font-extrabold tracking-[0.35em] text-zinc-900 outline-none focus:border-[#ff2e93] dark:border-pink-300/20 dark:bg-[#360b1e]/85 dark:text-white"
						/>
					</div>

					<div>
						<label
							for="new-mpin-input"
							class="mb-1 block px-1 text-[11px] font-bold tracking-wider text-zinc-500 uppercase dark:text-pink-200/70"
						>
							New 6-Digit MPIN
						</label>
						<input
							id="new-mpin-input"
							type="tel"
							inputmode="numeric"
							maxlength={6}
							autocomplete="off"
							placeholder="Enter new 6-digit PIN"
							value={newMpin}
							oninput={(e) => {
								const t = e.currentTarget as HTMLInputElement;
								newMpin = t.value.replace(/\D/g, '').slice(0, 6);
								t.value = newMpin;
								errorMsg = '';
							}}
							class="h-12 w-full rounded-2xl border border-pink-200 bg-pink-50/40 text-center font-mono text-lg font-extrabold tracking-[0.3em] text-zinc-900 outline-none placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:tracking-normal focus:border-[#ff2e93] dark:border-pink-300/20 dark:bg-[#360b1e]/85 dark:text-white"
						/>
					</div>

					{#if errorMsg}
						<p class="text-center text-xs font-medium text-rose-500 dark:text-rose-300">
							{errorMsg}
						</p>
					{/if}

					<button
						type="button"
						disabled={isConfirming || otp.length !== 6 || newMpin.length !== 6}
						onclick={handleConfirmMpin}
						class="mt-1 inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#d81b6f] text-xs font-bold tracking-wider text-white uppercase shadow-[0_10px_24px_rgba(255,46,147,0.4)] active:scale-95 disabled:opacity-50"
					>
						{#if isConfirming}
							<Loader2 class="h-4 w-4 animate-spin" />
							<span>Verifying...</span>
						{:else}
							<ShieldCheck class="h-4 w-4" />
							<span>Verify &amp; Save MPIN</span>
						{/if}
					</button>
				</div>
			{/if}
		</div>
	</div>
{/if}
