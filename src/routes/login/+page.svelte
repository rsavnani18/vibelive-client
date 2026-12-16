<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { Button } from '#lib/components/ui/button';
	import { auth } from '#lib/firebase';
	import { loginWithGoogle, loginWithMpinCustomToken, logoutUser } from '#lib/auth';
	import { mpinLoginSchema } from '#lib/schemas/auth';
	import { onAuthStateChanged } from 'firebase/auth';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import { Eye, EyeOff, Loader2, ShieldAlert, ShieldCheck } from '@lucide/svelte';

	const SUSPENDED_MSG =
		'Your account is suspended by admin. Please contact our email support: codevix26@gmail.com';

	let userId = $state('');
	let pinDigits = $state<string[]>(['', '', '', '', '', '']);
	let pinInputs = $state<(HTMLInputElement | null)[]>([null, null, null, null, null, null]);

	let showPin = $state(false);
	let isLoading = $state(false);
	let isGoogleLoading = $state(false);
	let serverError = $state('');
	let isSuspendedError = $state(false);
	let fieldErrors = $state<{ userId?: string; mpin?: string }>({});
	let touched = $state<{ userId: boolean; mpin: boolean }>({ userId: false, mpin: false });

	let mpin = $derived(pinDigits.join(''));
	let validation = $derived(mpinLoginSchema.safeParse({ userId, mpin }));

	$effect(() => {
		const cleanId = userId.replace(/\D/g, '').slice(0, 9);
		if (cleanId !== userId) {
			userId = cleanId;
		}
	});

	onMount(() => {
		if (page.url.searchParams.get('suspended') === '1') {
			serverError = SUSPENDED_MSG;
			isSuspendedError = true;
		}

		const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
			unsubscribe();
			if (currentUser && !isLoading && !isGoogleLoading && !isSuspendedError) {
				void goto('/', { replace: true });
			}
		});
		return () => unsubscribe();
	});

	async function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		try {
			await Haptics.impact({ style });
		} catch {
			// Browser fallback
		}
	}

	async function errorHaptic() {
		try {
			await Haptics.notification({ type: NotificationType.Error });
		} catch {
			// Browser fallback
		}
	}

	function validateFields(): boolean {
		const result = mpinLoginSchema.safeParse({ userId, mpin });
		if (result.success) {
			fieldErrors = {};
			return true;
		}
		const flattened = result.error.flatten().fieldErrors;
		fieldErrors = {
			userId: touched.userId ? flattened.userId?.[0] : undefined,
			mpin: touched.mpin ? flattened.mpin?.[0] : undefined
		};
		return false;
	}

	function blockNonDigitsBeforeInput(e: InputEvent) {
		if (e.data && /\D/.test(e.data)) {
			e.preventDefault();
		}
	}

	function handleUserIdInput(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		const cleaned = target.value.replace(/\D/g, '').slice(0, 9);
		userId = cleaned;
		target.value = cleaned;
		serverError = '';
		isSuspendedError = false;
		if (touched.userId) validateFields();
	}

	function handlePinInput(index: number, e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		const cleaned = target.value.replace(/\D/g, '');
		serverError = '';
		isSuspendedError = false;

		if (!cleaned) {
			pinDigits[index] = '';
			target.value = '';
			if (touched.mpin) validateFields();
			return;
		}

		const digit = cleaned[cleaned.length - 1];
		pinDigits[index] = digit;
		target.value = digit;
		void tapHaptic(ImpactStyle.Light);

		if (index < 5) {
			pinInputs[index + 1]?.focus();
		} else {
			touched.mpin = true;
			validateFields();
		}
	}

	function handlePinKeyDown(index: number, e: KeyboardEvent) {
		if (e.key === 'Backspace') {
			e.preventDefault();
			if (pinDigits[index] !== '') {
				pinDigits[index] = '';
				void tapHaptic(ImpactStyle.Light);
			} else if (index > 0) {
				pinDigits[index - 1] = '';
				pinInputs[index - 1]?.focus();
				void tapHaptic(ImpactStyle.Light);
			}
			if (touched.mpin) validateFields();
		} else if (e.key === 'ArrowLeft' && index > 0) {
			pinInputs[index - 1]?.focus();
		} else if (e.key === 'ArrowRight' && index < 5) {
			pinInputs[index + 1]?.focus();
		} else if (e.key === 'Enter') {
			void handleMpinLogin();
		}
	}

	function handlePinPaste(e: ClipboardEvent) {
		e.preventDefault();
		const pasted = e.clipboardData?.getData('text').replace(/\D/g, '').slice(0, 6) ?? '';
		if (!pasted) return;

		for (let i = 0; i < 6; i++) {
			pinDigits[i] = pasted[i] ?? '';
		}
		touched.mpin = true;
		validateFields();
		void tapHaptic(ImpactStyle.Medium);

		const nextFocusIndex = Math.min(pasted.length, 5);
		pinInputs[nextFocusIndex]?.focus();
	}

	async function redirectAfterAuth(user: { isProfileComplete?: boolean; isBlocked?: boolean }) {
		if (user?.isBlocked) {
			await logoutUser();
			isSuspendedError = true;
			throw new Error(SUSPENDED_MSG);
		}
		if (user?.isProfileComplete) {
			await goto('/home', { replace: true });
		} else {
			await goto('/onboarding', { replace: true });
		}
	}

	function formatAuthError(err: unknown, fallback: string): string {
		if (err && typeof err === 'object' && 'code' in err) {
			const code = String((err as { code?: string }).code);
			if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
				return 'Sign-in was cancelled.';
			}
			if (code === 'auth/network-request-failed') {
				return 'Network error. Please check your internet connection.';
			}
		}
		if (err instanceof Error && err.message) {
			return err.message;
		}
		return fallback;
	}

	async function handleMpinLogin() {
		if (isLoading || isGoogleLoading) return;
		serverError = '';
		isSuspendedError = false;
		touched = { userId: true, mpin: true };

		if (!validateFields() || !validation.success) {
			await errorHaptic();
			return;
		}

		isLoading = true;
		await tapHaptic(ImpactStyle.Medium);

		try {
			const res = await fetch(`${PUBLIC_API_BASE_URL}/auth/mpin-login`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(validation.data)
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				if (data?.code === 'ACCOUNT_SUSPENDED') {
					isSuspendedError = true;
				}
				throw new Error(data.error || 'Invalid User ID or Security PIN.');
			}

			await loginWithMpinCustomToken(data.customToken);
			await redirectAfterAuth(data.user);
		} catch (err: unknown) {
			await errorHaptic();
			serverError = formatAuthError(err, 'Unable to sign in. Please try again.');
		} finally {
			isLoading = false;
		}
	}

	async function handleGoogleLogin() {
		if (isLoading || isGoogleLoading) return;
		serverError = '';
		isSuspendedError = false;
		isGoogleLoading = true;
		await tapHaptic(ImpactStyle.Medium);

		try {
			const userCred = await loginWithGoogle();
			const idToken = await userCred.user.getIdToken();

			const res = await fetch(`${PUBLIC_API_BASE_URL}/auth/sync`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				}
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				if (data?.code === 'ACCOUNT_SUSPENDED') {
					await logoutUser();
					isSuspendedError = true;
				}
				throw new Error(data.error || 'Unable to sync your account.');
			}

			await redirectAfterAuth(data.user);
		} catch (err: unknown) {
			await errorHaptic();
			serverError = formatAuthError(err, 'Google Sign-In failed. Please try again.');
		} finally {
			isGoogleLoading = false;
		}
	}
</script>

<div
	class="relative flex min-h-dvh w-full flex-col items-center justify-between overflow-x-hidden overscroll-none bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] text-white select-none"
>
	<div
		class="pointer-events-none absolute top-20 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-[#ff2e93]/25 blur-[75px]"
	></div>

	<header class="relative z-10 flex flex-col items-center pt-1 text-center">
		<div class="inline-flex items-center gap-1.5">
			<h1 class="text-[2.5rem] leading-none font-black tracking-tight drop-shadow-sm">
				<span class="text-white">Vibe</span><span
					class="bg-gradient-to-r from-[#ff2e93] via-[#ff4da6] to-[#ff85c8] bg-clip-text text-transparent"
					>Live</span
				>
			</h1>
			<span class="mt-1 h-2 w-2 animate-pulse rounded-full bg-[#ff2e93] shadow-[0_0_10px_#ff2e93]"
			></span>
		</div>
		<p class="mt-2 text-xs font-medium tracking-[0.14em] text-pink-200/75">
			Where Every Voice Finds Its Vibe
		</p>
	</header>

	<main class="relative z-10 my-auto flex w-full max-w-[370px] flex-col items-center">
		<div class="pointer-events-none relative z-10 -mb-7 flex justify-center">
			<img
				src="/vibe-live.webp"
				alt="VibeLive Host"
				draggable="false"
				class="h-44 w-auto object-contain drop-shadow-[0_12px_24px_rgba(255,46,147,0.38)] [mask-image:linear-gradient(to_bottom,black_84%,transparent_100%)] sm:h-48"
			/>
		</div>

		<div
			class="relative z-20 w-full rounded-[28px] border border-pink-300/20 bg-[#230613]/92 p-5 pt-6 shadow-[0_24px_60px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-2xl"
		>
			<div class="space-y-4">
				<!-- 9-Digit User ID -->
				<div class="space-y-1.5">
					<div class="flex items-center justify-between px-1">
						<label
							for="vl-uid-input"
							class="text-[11px] font-semibold tracking-[0.14em] text-pink-200/75 uppercase"
						>
							9-Digit User ID
						</label>
						<span class="font-mono text-[11px] text-pink-200/45">{userId.length}/9</span>
					</div>

					<input
						id="vl-uid-input"
						name="vl_numeric_uid_nocache"
						type="tel"
						inputmode="numeric"
						pattern="[0-9]*"
						autocomplete="off"
						autocorrect="off"
						autocapitalize="off"
						spellcheck={false}
						data-lpignore="true"
						data-1p-ignore="true"
						maxlength={9}
						placeholder="000 000 000"
						value={userId}
						onbeforeinput={blockNonDigitsBeforeInput}
						oninput={handleUserIdInput}
						onblur={() => {
							touched.userId = true;
							validateFields();
						}}
						disabled={isLoading || isGoogleLoading}
						class="no-autofill-bg h-12 w-full rounded-2xl border border-pink-400/20 bg-[#360b1e]/85 px-4 text-center font-mono text-lg font-bold tracking-[0.26em] text-white shadow-inner transition-all outline-none placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-[0.15em] placeholder:text-pink-200/25 focus:border-[#ff2e93] focus:bg-[#440e26] focus:ring-2 focus:ring-[#ff2e93]/30 disabled:opacity-50"
					/>

					{#if fieldErrors.userId}
						<p class="px-1 text-center text-[11px] font-medium text-rose-300">
							{fieldErrors.userId}
						</p>
					{/if}
				</div>

				<!-- 6-Digit PIN -->
				<div class="space-y-2">
					<div class="flex items-center justify-between px-1">
						<span class="text-[11px] font-semibold tracking-[0.14em] text-pink-200/75 uppercase">
							6-Digit Security PIN
						</span>
						<button
							type="button"
							onclick={() => {
								showPin = !showPin;
								void tapHaptic(ImpactStyle.Light);
							}}
							class="inline-flex items-center gap-1 text-[11px] font-medium text-pink-300/80 transition hover:text-white"
						>
							{#if showPin}
								<EyeOff class="h-3.5 w-3.5" />
								<span>Hide</span>
							{:else}
								<Eye class="h-3.5 w-3.5" />
								<span>Show</span>
							{/if}
						</button>
					</div>

					<div class="grid grid-cols-6 gap-2" onpaste={handlePinPaste}>
						{#each pinDigits as digit, i}
							<input
								bind:this={pinInputs[i]}
								name={`vl_pin_digit_${i}`}
								type="tel"
								inputmode="numeric"
								pattern="[0-9]*"
								autocomplete="off"
								autocorrect="off"
								spellcheck={false}
								data-lpignore="true"
								data-1p-ignore="true"
								maxlength={1}
								aria-label={`PIN digit ${i + 1}`}
								value={digit}
								onbeforeinput={blockNonDigitsBeforeInput}
								oninput={(e) => handlePinInput(i, e)}
								onkeydown={(e) => handlePinKeyDown(i, e)}
								disabled={isLoading || isGoogleLoading}
								class="no-autofill-bg h-12 w-full rounded-2xl border border-pink-400/20 bg-[#360b1e]/85 text-center font-mono text-lg font-bold text-white shadow-inner transition-all outline-none focus:border-[#ff2e93] focus:bg-[#440e26] focus:ring-2 focus:ring-[#ff2e93]/30 disabled:opacity-50 {showPin
									? ''
									: 'pin-masked'}"
							/>
						{/each}
					</div>

					{#if fieldErrors.mpin}
						<p class="px-1 text-center text-[11px] font-medium text-rose-300">
							{fieldErrors.mpin}
						</p>
					{/if}
				</div>

				<!-- Server / Suspension Error -->
				{#if serverError}
					<div
						role="alert"
						class="rounded-2xl border px-3.5 py-2.5 text-center text-xs leading-relaxed font-medium {isSuspendedError
							? 'border-amber-400/45 bg-amber-950/75 text-amber-100'
							: 'border-rose-400/30 bg-rose-950/70 text-rose-200'}"
					>
						{#if isSuspendedError}
							<div class="mb-1 flex items-center justify-center gap-1.5 font-bold text-amber-300">
								<ShieldAlert class="h-4 w-4 shrink-0" />
								<span>Account Suspended</span>
							</div>
						{/if}
						<p class="select-text">{serverError}</p>
					</div>
				{/if}

				<Button
					type="button"
					onclick={handleMpinLogin}
					disabled={isLoading || isGoogleLoading}
					class="mt-1 h-12 w-full rounded-2xl bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#d81b6f] text-sm font-bold tracking-[0.18em] text-white uppercase shadow-[0_10px_28px_rgba(255,46,147,0.42)] transition-all hover:brightness-110 active:scale-[0.97]"
				>
					{#if isLoading}
						<Loader2 class="mr-2 h-4 w-4 animate-spin" />
						Verifying...
					{:else}
						Login
					{/if}
				</Button>
			</div>

			<div class="my-4 flex items-center gap-3">
				<div class="h-px flex-1 bg-gradient-to-r from-transparent via-pink-300/20 to-transparent"></div>
				<span class="text-[10px] font-semibold tracking-[0.2em] text-pink-200/45 uppercase"
					>or continue with</span
				>
				<div class="h-px flex-1 bg-gradient-to-r from-transparent via-pink-300/20 to-transparent"></div>
			</div>

			<Button
				type="button"
				variant="outline"
				onclick={handleGoogleLogin}
				disabled={isLoading || isGoogleLoading}
				class="h-12 w-full rounded-2xl border-white/15 bg-white text-sm font-semibold text-zinc-900 shadow-[0_6px_20px_rgba(0,0,0,0.3)] transition-all hover:bg-zinc-100 active:scale-[0.97]"
			>
				{#if isGoogleLoading}
					<Loader2 class="mr-2 h-4 w-4 animate-spin text-zinc-700" />
					Connecting...
				{:else}
					<svg class="mr-2.5 h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
						<path
							fill="#4285F4"
							d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
						/>
						<path
							fill="#34A853"
							d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
						/>
						<path
							fill="#FBBC05"
							d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
						/>
						<path
							fill="#EA4335"
							d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
						/>
					</svg>
					Sign In With Google
				{/if}
			</Button>
		</div>
	</main>

	<footer class="relative z-10 flex items-center gap-1.5 pt-3 text-[11px] text-pink-200/50">
		<ShieldCheck class="h-3.5 w-3.5 text-pink-400/70" />
		<span>18+ Community &bull; Secure End-to-End Session</span>
	</footer>
</div>

<style>
	.pin-masked {
		-webkit-text-security: disc;
	}

	.no-autofill-bg:-webkit-autofill,
	.no-autofill-bg:-webkit-autofill:hover,
	.no-autofill-bg:-webkit-autofill:focus {
		-webkit-text-fill-color: #ffffff;
		-webkit-box-shadow: 0 0 0px 1000px #360b1e inset;
		transition: background-color 5000s ease-in-out 0s;
	}
</style>
