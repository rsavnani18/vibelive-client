<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PUBLIC_API_BASE_URL, PUBLIC_IMAGEKIT_PUBLIC_KEY } from '$app/env/public';
	import { auth } from '#lib/firebase';
	import { isNativeApp, logoutUser } from '#lib/auth';
	import { onboardingSchema } from '#lib/schemas/auth';
	import { Button } from '#lib/components/ui/button';
	import { onAuthStateChanged, type User } from 'firebase/auth';
	import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
	import { Geolocation } from '@capacitor/geolocation';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import {
		Calendar,
		Camera as CameraIcon,
		Check,
		ChevronDown,
		Loader2,
		Mars,
		Sparkles,
		UserRound,
		Venus,
		X,
		ZoomIn,
		ZoomOut
	} from '@lucide/svelte';

	const currentYear = new Date().getFullYear();
	const maxBirthYear = currentYear - 18;
	const birthYears = Array.from({ length: maxBirthYear - 1944 }, (_, idx) => maxBirthYear - idx);
	const CROP_VIEWPORT = 256;

	// Session state
	let sessionReady = $state(false);
	let activeUser = $state<User | null>(null);

	// Form state
	let avatarUrl = $state('');
	let username = $state('');
	let birthYear = $state<number | null>(null);
	let gender = $state<'male' | 'female' | null>(null);
	let coords = $state<{ lat?: number; lng?: number }>({});

	// UI state
	let showYearSheet = $state(false);
	let isUploadingAvatar = $state(false);
	let isSubmitting = $state(false);
	let serverError = $state('');
	let fieldErrors = $state<{ username?: string; birthYear?: string; gender?: string }>({});

	// Browser hidden input
	let fileInputRef = $state<HTMLInputElement | null>(null);

	// Round cropper state
	let cropImageSrc = $state<string | null>(null);
	let cropImgElement = $state<HTMLImageElement | null>(null);
	let imgNatural = $state<{ w: number; h: number }>({ w: 1, h: 1 });
	let zoom = $state(1);
	let pan = $state<{ x: number; y: number }>({ x: 0, y: 0 });
	let isDragging = $state(false);
	let dragStart = $state<{ x: number; y: number }>({ x: 0, y: 0 });

	let usernameCharCount = $derived(Array.from(username).length);

	let baseScale = $derived.by(() => {
		const minSide = Math.min(imgNatural.w, imgNatural.h);
		return CROP_VIEWPORT / minSide;
	});

	let effectiveScale = $derived(baseScale * zoom);

	async function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		try {
			await Haptics.impact({ style });
		} catch {
			// Browser fallback
		}
	}

	async function notifyHaptic(type: NotificationType) {
		try {
			await Haptics.notification({ type });
		} catch {
			// Browser fallback
		}
	}

	async function requestLocationPermission() {
		try {
			if (isNativeApp()) {
				const perm = await Geolocation.requestPermissions();
				if (perm.location === 'granted' || perm.coarseLocation === 'granted') {
					const pos = await Geolocation.getCurrentPosition({
						enableHighAccuracy: false,
						timeout: 8000
					});
					coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
				}
			} else if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
				navigator.geolocation.getCurrentPosition(
					(pos) => {
						coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
					},
					() => {
						// Gracefully ignore denial
					},
					{ enableHighAccuracy: false, timeout: 8000 }
				);
			}
		} catch {
			// Silent fallback
		}
	}

	onMount(() => {
		const unsubscribe = onAuthStateChanged(auth, async (user) => {
			unsubscribe();

			if (!user) {
				await goto('/login', { replace: true });
				return;
			}

			activeUser = user;

			// Verify if account is suspended or profile is already completed
			try {
				const idToken = await user.getIdToken();
				const res = await fetch(`${PUBLIC_API_BASE_URL}/auth/sync`, {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						Authorization: `Bearer ${idToken}`
					}
				});

				const data = await res.json().catch(() => ({}));
				if (
					(res.status === 403 && data?.code === 'ACCOUNT_SUSPENDED') ||
					data?.user?.isBlocked === true ||
					data?.user?.isActive === false
				) {
					await logoutUser();
					await goto('/login?suspended=1', { replace: true });
					return;
				}
				if (res.status === 401 || res.status === 403) {
					await logoutUser();
					await goto('/login', { replace: true });
					return;
				}
				if (res.ok && data?.user?.isProfileComplete) {
					await goto('/home', { replace: true });
					return;
				}
			} catch {
				// Proceed to onboarding form
			}

			sessionReady = true;
			void requestLocationPermission();
		});

		return () => unsubscribe();
	});

	async function handleAvatarCircleClick() {
		if (isUploadingAvatar || isSubmitting) return;
		serverError = '';
		await tapHaptic(ImpactStyle.Light);

		if (isNativeApp()) {
			try {
				await Camera.requestPermissions({ permissions: ['photos', 'camera'] });
				const photo = await Camera.getPhoto({
					quality: 90,
					allowEditing: false,
					resultType: CameraResultType.DataUrl,
					source: CameraSource.Prompt
				});

				if (photo.dataUrl && photo.dataUrl.startsWith('data:image/')) {
					openCropper(photo.dataUrl);
				}
			} catch {
				// User cancelled or denied native picker
			}
		} else {
			fileInputRef?.click();
		}
	}

	function handleBrowserFileChange(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		const file = target.files?.[0];
		target.value = '';

		if (!file) return;

		if (!file.type || !file.type.startsWith('image/')) {
			return;
		}

		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
				openCropper(reader.result);
			}
		};
		reader.readAsDataURL(file);
	}

	function openCropper(dataUrl: string) {
		zoom = 1;
		pan = { x: 0, y: 0 };
		cropImageSrc = dataUrl;
	}

	function handleCropImageLoad(e: Event) {
		const img = e.currentTarget as HTMLImageElement;
		imgNatural = { w: img.naturalWidth || 1, h: img.naturalHeight || 1 };
	}

	function handleCropImageError() {
		cropImageSrc = null;
	}

	function clampPan(nextX: number, nextY: number, currentZoom = zoom) {
		const scale = baseScale * currentZoom;
		const scaledW = imgNatural.w * scale;
		const scaledH = imgNatural.h * scale;
		const maxX = Math.max(0, (scaledW - CROP_VIEWPORT) / 2);
		const maxY = Math.max(0, (scaledH - CROP_VIEWPORT) / 2);

		return {
			x: Math.min(maxX, Math.max(-maxX, nextX)),
			y: Math.min(maxY, Math.max(-maxY, nextY))
		};
	}

	function handlePointerDown(e: PointerEvent) {
		isDragging = true;
		dragStart = { x: e.clientX - pan.x, y: e.clientY - pan.y };
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}

	function handlePointerMove(e: PointerEvent) {
		if (!isDragging) return;
		pan = clampPan(e.clientX - dragStart.x, e.clientY - dragStart.y);
	}

	function handlePointerUp(e: PointerEvent) {
		if (!isDragging) return;
		isDragging = false;
		(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
	}

	function handleZoomChange(newZoom: number) {
		zoom = Math.min(3, Math.max(1, newZoom));
		pan = clampPan(pan.x, pan.y, zoom);
	}

	async function confirmCropAndUpload() {
		if (!cropImgElement || isUploadingAvatar) return;

		isUploadingAvatar = true;
		serverError = '';
		await tapHaptic(ImpactStyle.Medium);

		try {
			const OUTPUT_SIZE = 512;
			const canvas = document.createElement('canvas');
			canvas.width = OUTPUT_SIZE;
			canvas.height = OUTPUT_SIZE;

			const ctx = canvas.getContext('2d');
			if (!ctx) throw new Error('Image processor unavailable.');

			ctx.beginPath();
			ctx.arc(OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, 0, Math.PI * 2);
			ctx.closePath();
			ctx.clip();

			const ratio = OUTPUT_SIZE / CROP_VIEWPORT;
			const drawW = imgNatural.w * effectiveScale * ratio;
			const drawH = imgNatural.h * effectiveScale * ratio;
			const drawX = OUTPUT_SIZE / 2 - drawW / 2 + pan.x * ratio;
			const drawY = OUTPUT_SIZE / 2 - drawH / 2 + pan.y * ratio;

			ctx.drawImage(cropImgElement, drawX, drawY, drawW, drawH);

			const blob: Blob = await new Promise((resolve, reject) => {
				canvas.toBlob(
					(b) => (b ? resolve(b) : reject(new Error('Failed to optimize avatar image.'))),
					'image/webp',
					0.9
				);
			});

			const currentUser = activeUser ?? auth.currentUser;
			if (!currentUser) {
				await goto('/login', { replace: true });
				return;
			}

			const idToken = await currentUser.getIdToken();
			const ikAuthRes = await fetch(`${PUBLIC_API_BASE_URL}/imagekit/auth`, {
				headers: {
					Authorization: `Bearer ${idToken}`
				}
			});
			const ikAuth = await ikAuthRes.json().catch(() => ({}));
			if (!ikAuthRes.ok) {
				if (ikAuthRes.status === 403 && ikAuth?.code === 'ACCOUNT_SUSPENDED') {
					await logoutUser();
					await goto('/login?suspended=1', { replace: true });
					return;
				}
				throw new Error(ikAuth.error || 'Unable to authorize avatar upload.');
			}

			const publicKey = ikAuth.publicKey || PUBLIC_IMAGEKIT_PUBLIC_KEY;
			if (!publicKey) {
				throw new Error('Media service configuration is incomplete.');
			}

			const fileName = `avatar_${currentUser.uid}_${Date.now()}.webp`;
			const formData = new FormData();
			formData.append('file', blob, fileName);
			formData.append('fileName', fileName);
			formData.append('folder', '/vibelive/avatars');
			formData.append('publicKey', publicKey);
			formData.append('signature', ikAuth.signature);
			formData.append('expire', String(ikAuth.expire));
			formData.append('token', ikAuth.token);

			const uploadRes = await fetch('https://upload.imagekit.io/api/v1/files/upload', {
				method: 'POST',
				body: formData
			});
			const uploadData = await uploadRes.json().catch(() => ({}));
			if (!uploadRes.ok || !uploadData.url) {
				throw new Error(uploadData.message || 'Avatar upload failed. Please try again.');
			}

			avatarUrl = uploadData.url;
			cropImageSrc = null;
			await notifyHaptic(NotificationType.Success);
		} catch (err: unknown) {
			await notifyHaptic(NotificationType.Error);
			serverError = err instanceof Error ? err.message : 'Unable to upload avatar right now.';
		} finally {
			isUploadingAvatar = false;
		}
	}

	function handleUsernameInput(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		const chars = Array.from(target.value);
		if (chars.length > 20) {
			const sliced = chars.slice(0, 20).join('');
			username = sliced;
			target.value = sliced;
		} else {
			username = target.value;
		}
		if (fieldErrors.username) {
			fieldErrors = { ...fieldErrors, username: undefined };
		}
	}

	function selectBirthYear(year: number) {
		birthYear = year;
		showYearSheet = false;
		fieldErrors = { ...fieldErrors, birthYear: undefined };
		void tapHaptic(ImpactStyle.Light);
	}

	function selectGender(selected: 'male' | 'female') {
		gender = selected;
		fieldErrors = { ...fieldErrors, gender: undefined };
		void tapHaptic(ImpactStyle.Light);
	}

	async function handleCompleteOnboarding() {
		if (isSubmitting || isUploadingAvatar) return;
		serverError = '';

		const parsed = onboardingSchema.safeParse({
			username,
			birthYear,
			gender,
			avatarUrl
		});

		if (!parsed.success) {
			const flat = parsed.error.flatten().fieldErrors;
			fieldErrors = {
				username: flat.username?.[0],
				birthYear: flat.birthYear?.[0],
				gender: flat.gender?.[0]
			};
			await notifyHaptic(NotificationType.Error);
			return;
		}

		isSubmitting = true;
		await tapHaptic(ImpactStyle.Medium);

		try {
			const currentUser = activeUser ?? auth.currentUser;
			if (!currentUser) {
				await goto('/login', { replace: true });
				return;
			}

			const idToken = await currentUser.getIdToken();
			const res = await fetch(`${PUBLIC_API_BASE_URL}/user/complete-onboarding`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({
					username: parsed.data.username,
					birthYear: parsed.data.birthYear,
					gender: parsed.data.gender,
					avatarUrl: parsed.data.avatarUrl,
					...(coords.lat !== undefined && coords.lng !== undefined
						? { lat: coords.lat, lng: coords.lng }
						: {})
				})
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				if (res.status === 403 && data?.code === 'ACCOUNT_SUSPENDED') {
					await logoutUser();
					await goto('/login?suspended=1', { replace: true });
					return;
				}
				throw new Error(data.error || 'Unable to save your profile.');
			}

			await notifyHaptic(NotificationType.Success);
			await goto('/home', { replace: true });
		} catch (err: unknown) {
			await notifyHaptic(NotificationType.Error);
			serverError = err instanceof Error ? err.message : 'Something went wrong. Please try again.';
		} finally {
			isSubmitting = false;
		}
	}
</script>

<!-- Hidden Single-Image Picker for Web Browser -->
<input
	bind:this={fileInputRef}
	type="file"
	accept="image/*"
	onchange={handleBrowserFileChange}
	class="hidden"
/>

{#if !sessionReady}
	<div
		class="flex min-h-dvh w-full items-center justify-center bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] text-white"
	>
		<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
	</div>
{:else}
	<div
		class="relative flex min-h-dvh w-full flex-col justify-between overflow-x-hidden overscroll-none bg-[radial-gradient(circle_at_50%_14%,#5b1030_0%,#2d0717_48%,#130209_100%)] px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-white select-none"
	>
		<!-- Ambient Glow -->
		<div
			class="pointer-events-none absolute top-16 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-[#ff2e93]/20 blur-[70px]"
		></div>

		<!-- Header -->
		<header class="relative z-10 flex flex-col items-center text-center">
			<div
				class="inline-flex items-center gap-1.5 rounded-full border border-pink-400/20 bg-pink-500/10 px-3 py-1 text-[11px] font-semibold tracking-[0.16em] text-pink-200 uppercase"
			>
				<Sparkles class="h-3 w-3 text-[#ff2e93]" />
				<span>Profile Setup</span>
			</div>
			<h1 class="mt-2.5 text-2xl font-extrabold tracking-tight text-white">
				Complete Your Profile
			</h1>
			<p class="mt-1 text-xs text-pink-200/65">
				Personalize your identity before joining live rooms
			</p>
		</header>

		<!-- Main Form -->
		<main class="relative z-10 mx-auto my-auto flex w-full max-w-[380px] flex-col items-center py-4">
			<!-- Center Circular Avatar Uploader -->
			<div class="mb-6 flex flex-col items-center">
				<button
					type="button"
					onclick={handleAvatarCircleClick}
					disabled={isUploadingAvatar || isSubmitting}
					aria-label="Select profile photo"
					class="group relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-dashed border-pink-400/50 bg-[#2d0818]/90 shadow-[0_12px_35px_rgba(255,46,147,0.28)] transition-all hover:border-[#ff2e93] active:scale-95"
				>
					{#if avatarUrl}
						<img
							src={avatarUrl}
							alt="Profile Avatar"
							class="h-full w-full rounded-full object-cover"
						/>
					{:else}
						<UserRound class="h-10 w-10 stroke-[1.6] text-pink-300/80" />
					{/if}

					<span
						class="absolute right-0 bottom-0 flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#230613] bg-gradient-to-tr from-[#ff2e93] to-[#ff6bb5] text-white shadow-lg transition-transform group-hover:scale-105"
					>
						{#if isUploadingAvatar}
							<Loader2 class="h-4 w-4 animate-spin" />
						{:else}
							<CameraIcon class="h-4 w-4" />
						{/if}
					</span>
				</button>

				<span class="mt-2.5 text-xs font-medium text-pink-200/75">
					{avatarUrl ? 'Tap to change photo' : 'Tap to add photo'}
				</span>
			</div>

			<!-- Form Card -->
			<div
				class="w-full space-y-5 rounded-[28px] border border-pink-300/20 bg-[#230613]/92 p-5 shadow-[0_24px_60px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-2xl"
			>
				<!-- Username -->
				<div class="space-y-1.5">
					<div class="flex items-center justify-between px-1">
						<label
							for="vl-username"
							class="text-[11px] font-semibold tracking-[0.14em] text-pink-200/80 uppercase"
						>
							Username
						</label>
						<span class="font-mono text-[11px] text-pink-200/50">{usernameCharCount}/20</span>
					</div>

					<input
						id="vl-username"
						type="text"
						autocomplete="off"
						autocorrect="off"
						spellcheck={false}
						placeholder="Enter your display name"
						value={username}
						oninput={handleUsernameInput}
						disabled={isSubmitting}
						class="h-12 w-full rounded-2xl border border-pink-400/20 bg-[#360b1e]/85 px-4 text-sm font-semibold text-white shadow-inner transition-all outline-none placeholder:font-normal placeholder:text-pink-200/30 focus:border-[#ff2e93] focus:bg-[#440e26] focus:ring-2 focus:ring-[#ff2e93]/30 disabled:opacity-50"
					/>

					{#if fieldErrors.username}
						<p class="px-1 text-[11px] font-medium text-rose-300">{fieldErrors.username}</p>
					{/if}
				</div>

				<!-- Birth Year Selector -->
				<div class="space-y-1.5">
					<span
						class="block px-1 text-[11px] font-semibold tracking-[0.14em] text-pink-200/80 uppercase"
					>
						Enter Birth Year
					</span>

					<button
						type="button"
						onclick={() => {
							showYearSheet = true;
							void tapHaptic(ImpactStyle.Light);
						}}
						disabled={isSubmitting}
						class="flex h-12 w-full items-center justify-between rounded-2xl border border-pink-400/20 bg-[#360b1e]/85 px-4 text-left text-sm transition-all outline-none hover:border-pink-400/40 focus:border-[#ff2e93] focus:ring-2 focus:ring-[#ff2e93]/30 active:scale-[0.99] disabled:opacity-50"
					>
						<span class="flex items-center gap-2.5">
							<Calendar class="h-4 w-4 text-[#ff2e93]" />
							{#if birthYear}
								<span class="font-bold tracking-wide text-white">{birthYear}</span>
								<span
									class="rounded-full bg-pink-500/20 px-2 py-0.5 text-[10px] font-semibold text-pink-200"
								>
									{currentYear - birthYear} yrs
								</span>
							{:else}
								<span class="text-pink-200/35">Select your birth year</span>
							{/if}
						</span>
						<ChevronDown class="h-4 w-4 text-pink-200/50" />
					</button>

					{#if fieldErrors.birthYear}
						<p class="px-1 text-[11px] font-medium text-rose-300">{fieldErrors.birthYear}</p>
					{/if}
				</div>

				<!-- Gender Selection -->
				<div class="space-y-2">
					<span
						class="block px-1 text-[11px] font-semibold tracking-[0.14em] text-pink-200/80 uppercase"
					>
						Gender
					</span>

					<div class="grid grid-cols-2 gap-3">
						<button
							type="button"
							onclick={() => selectGender('male')}
							disabled={isSubmitting}
							class="flex h-12 items-center justify-center gap-2 rounded-2xl border text-xs font-bold tracking-[0.16em] uppercase transition-all active:scale-[0.97] {gender ===
							'male'
								? 'border-[#ff2e93] bg-gradient-to-r from-[#ff2e93]/30 to-[#d81b6f]/30 text-white shadow-[0_0_20px_rgba(255,46,147,0.35)]'
								: 'border-pink-400/20 bg-[#360b1e]/75 text-pink-200/70 hover:border-pink-400/40 hover:text-white'}"
						>
							<Mars class="h-4 w-4 {gender === 'male' ? 'text-[#ff4da6]' : 'text-pink-200/60'}" />
							<span>Male</span>
						</button>

						<button
							type="button"
							onclick={() => selectGender('female')}
							disabled={isSubmitting}
							class="flex h-12 items-center justify-center gap-2 rounded-2xl border text-xs font-bold tracking-[0.16em] uppercase transition-all active:scale-[0.97] {gender ===
							'female'
								? 'border-[#ff2e93] bg-gradient-to-r from-[#ff2e93]/30 to-[#d81b6f]/30 text-white shadow-[0_0_20px_rgba(255,46,147,0.35)]'
								: 'border-pink-400/20 bg-[#360b1e]/75 text-pink-200/70 hover:border-pink-400/40 hover:text-white'}"
						>
							<Venus class="h-4 w-4 {gender === 'female' ? 'text-[#ff4da6]' : 'text-pink-200/60'}" />
							<span>Female</span>
						</button>
					</div>

					{#if fieldErrors.gender}
						<p class="px-1 text-[11px] font-medium text-rose-300">{fieldErrors.gender}</p>
					{/if}
				</div>

				<!-- Server Error -->
				{#if serverError}
					<div
						role="alert"
						class="rounded-xl border border-rose-400/30 bg-rose-950/70 px-3 py-2 text-center text-xs font-medium text-rose-200"
					>
						{serverError}
					</div>
				{/if}

				<!-- Submit CTA -->
				<Button
					type="button"
					onclick={handleCompleteOnboarding}
					disabled={isSubmitting || isUploadingAvatar}
					class="mt-1 h-12 w-full rounded-2xl bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#d81b6f] text-sm font-bold tracking-[0.16em] text-white uppercase shadow-[0_10px_28px_rgba(255,46,147,0.42)] transition-all hover:brightness-110 active:scale-[0.97]"
				>
					{#if isSubmitting}
						<Loader2 class="mr-2 h-4 w-4 animate-spin" />
						Completing Setup...
					{:else}
						Continue
					{/if}
				</Button>
			</div>
		</main>

		<footer class="relative z-10 text-center text-[11px] text-pink-200/45">
			Gender selection is permanent once confirmed
		</footer>
	</div>
{/if}

<!-- Round Avatar Cropper Modal -->
{#if cropImageSrc}
	<div
		class="fixed inset-0 z-50 flex flex-col items-center justify-between bg-black/92 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-white backdrop-blur-xl"
	>
		<div class="flex w-full max-w-sm items-center justify-between">
			<button
				type="button"
				onclick={() => (cropImageSrc = null)}
				disabled={isUploadingAvatar}
				class="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
				aria-label="Cancel crop"
			>
				<X class="h-5 w-5" />
			</button>
			<h2 class="text-sm font-bold tracking-wider uppercase">Adjust Avatar</h2>
			<div class="w-10"></div>
		</div>

		<div class="my-auto flex flex-col items-center">
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				onpointerdown={handlePointerDown}
				onpointermove={handlePointerMove}
				onpointerup={handlePointerUp}
				onpointercancel={handlePointerUp}
				class="relative h-64 w-64 cursor-grab touch-none overflow-hidden rounded-full border-2 border-[#ff2e93] bg-[#1a040e] shadow-[0_0_0_9999px_rgba(0,0,0,0.65),0_0_30px_rgba(255,46,147,0.45)] active:cursor-grabbing"
			>
				<img
					bind:this={cropImgElement}
					src={cropImageSrc}
					alt="Crop preview"
					onload={handleCropImageLoad}
					onerror={handleCropImageError}
					draggable="false"
					style="width: {imgNatural.w * effectiveScale}px; height: {imgNatural.h *
						effectiveScale}px; transform: translate(calc(-50% + {pan.x}px), calc(-50% + {pan.y}px));"
					class="pointer-events-none absolute top-1/2 left-1/2 max-w-none select-none"
				/>
			</div>

			<div class="mt-7 flex w-64 items-center gap-3">
				<button
					type="button"
					onclick={() => handleZoomChange(zoom - 0.15)}
					class="text-pink-200/70 hover:text-white"
					aria-label="Zoom out"
				>
					<ZoomOut class="h-4 w-4" />
				</button>
				<input
					type="range"
					min="1"
					max="3"
					step="0.02"
					value={zoom}
					oninput={(e) => handleZoomChange(parseFloat((e.currentTarget as HTMLInputElement).value))}
					class="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-pink-300/25 accent-[#ff2e93]"
				/>
				<button
					type="button"
					onclick={() => handleZoomChange(zoom + 0.15)}
					class="text-pink-200/70 hover:text-white"
					aria-label="Zoom in"
				>
					<ZoomIn class="h-4 w-4" />
				</button>
			</div>
			<p class="mt-2 text-[11px] text-pink-200/55">Drag to reposition &bull; Slide to zoom</p>
		</div>

		<div class="w-full max-w-sm">
			<Button
				type="button"
				onclick={confirmCropAndUpload}
				disabled={isUploadingAvatar}
				class="h-12 w-full rounded-2xl bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#d81b6f] text-sm font-bold tracking-[0.16em] text-white uppercase shadow-[0_10px_28px_rgba(255,46,147,0.45)]"
			>
				{#if isUploadingAvatar}
					<Loader2 class="mr-2 h-4 w-4 animate-spin" />
					Uploading...
				{:else}
					<Check class="mr-2 h-4 w-4" />
					Save Avatar
				{/if}
			</Button>
		</div>
	</div>
{/if}

<!-- Native 18+ Birth Year Bottom Sheet -->
{#if showYearSheet}
	<div class="fixed inset-0 z-50 flex flex-col justify-end">
		<button
			type="button"
			aria-label="Close birth year picker"
			onclick={() => (showYearSheet = false)}
			class="absolute inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
		></button>

		<div
			class="relative z-10 flex max-h-[68dvh] w-full flex-col rounded-t-[30px] border-t border-pink-400/25 bg-[#230613] px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-white shadow-[0_-20px_50px_rgba(0,0,0,0.85)]"
		>
			<div class="mx-auto mb-3 h-1.5 w-12 rounded-full bg-pink-200/25"></div>

			<div class="mb-3 flex items-center justify-between border-b border-pink-300/15 pb-3">
				<div>
					<h3 class="text-base font-bold text-white">Select Birth Year</h3>
					<p class="text-[11px] text-pink-200/60">Minimum age requirement: 18+ years</p>
				</div>
				<button
					type="button"
					onclick={() => (showYearSheet = false)}
					class="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-pink-200 hover:bg-white/20"
					aria-label="Close"
				>
					<X class="h-4 w-4" />
				</button>
			</div>

			<div class="flex-1 space-y-1.5 overflow-y-auto pr-1">
				{#each birthYears as year}
					{@const isSelected = birthYear === year}
					<button
						type="button"
						onclick={() => selectBirthYear(year)}
						class="flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left transition-all active:scale-[0.99] {isSelected
							? 'border border-[#ff2e93] bg-gradient-to-r from-[#ff2e93]/30 to-[#d81b6f]/20 text-white shadow-md'
							: 'border border-transparent bg-[#32091b]/70 text-pink-100/85 hover:bg-[#3e0c22]'}"
					>
						<span class="font-mono text-base font-bold tracking-wider">{year}</span>
						<div class="flex items-center gap-2">
							<span class="text-xs text-pink-200/55">{currentYear - year} years old</span>
							{#if isSelected}
								<span
									class="flex h-5 w-5 items-center justify-center rounded-full bg-[#ff2e93] text-white"
								>
									<Check class="h-3 w-3 stroke-[3]" />
								</span>
							{/if}
						</div>
					</button>
				{/each}
			</div>
		</div>
	</div>
{/if}
