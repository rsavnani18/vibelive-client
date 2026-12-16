<script lang="ts">
	import { PUBLIC_API_BASE_URL, PUBLIC_IMAGEKIT_PUBLIC_KEY } from '$app/env/public';
	import { auth } from '#lib/firebase';
	import { isNativeApp } from '#lib/auth';
	import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import {
		Camera as CameraIcon,
		Check,
		Clock,
		Loader2,
		UserRound,
		X,
		ZoomIn,
		ZoomOut
	} from '@lucide/svelte';

	const CROP_VIEWPORT = 256;
	const COOLDOWN_MS = 24 * 60 * 60 * 1000;

	let {
		avatarUrl = '',
		username = 'User',
		avatarUpdatedAt = null,
		onUpdated
	}: {
		avatarUrl?: string;
		username?: string;
		avatarUpdatedAt?: string | null;
		onUpdated: (newUrl: string, updatedAt: string) => void;
	} = $props();

	let isUploading = $state(false);
	let errorMsg = $state('');
	let successMsg = $state('');
	let fileInputRef = $state<HTMLInputElement | null>(null);

	// Cropper state
	let cropImageSrc = $state<string | null>(null);
	let cropImgElement = $state<HTMLImageElement | null>(null);
	let imgNatural = $state<{ w: number; h: number }>({ w: 1, h: 1 });
	let zoom = $state(1);
	let pan = $state<{ x: number; y: number }>({ x: 0, y: 0 });
	let isDragging = $state(false);
	let dragStart = $state<{ x: number; y: number }>({ x: 0, y: 0 });

	let cooldownText = $derived.by(() => {
		if (!avatarUpdatedAt) return '';
		const last = new Date(avatarUpdatedAt).getTime();
		if (Number.isNaN(last)) return '';
		const diff = last + COOLDOWN_MS - Date.now();
		if (diff <= 0) return '';
		const hrs = Math.floor(diff / 3600000);
		const mins = Math.ceil((diff % 3600000) / 60000);
		return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
	});

	let isLocked = $derived(cooldownText !== '');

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

	async function handlePickAvatar() {
		if (isUploading) return;
		errorMsg = '';
		successMsg = '';

		if (isLocked) {
			errorMsg = `Avatar can be changed once every 24 hours. Next change in ${cooldownText}.`;
			await notifyHaptic(NotificationType.Warning);
			return;
		}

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
				// Cancelled
			}
		} else {
			fileInputRef?.click();
		}
	}

	function handleBrowserFileChange(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		const file = target.files?.[0];
		target.value = '';
		if (!file || !file.type.startsWith('image/')) return;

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

	async function confirmCropAndSave() {
		if (!cropImgElement || isUploading) return;
		const currentUser = auth.currentUser;
		if (!currentUser) return;

		isUploading = true;
		errorMsg = '';
		successMsg = '';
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

			const idToken = await currentUser.getIdToken();

			// 1. Get ImageKit signature (server enforces 24h cooldown here too)
			const ikAuthRes = await fetch(`${PUBLIC_API_BASE_URL}/imagekit/auth?purpose=avatar`, {
				headers: { Authorization: `Bearer ${idToken}` }
			});
			const ikAuth = await ikAuthRes.json().catch(() => ({}));
			if (!ikAuthRes.ok) {
				throw new Error(ikAuth.error || 'Avatar upload is currently locked.');
			}

			const publicKey = ikAuth.publicKey || PUBLIC_IMAGEKIT_PUBLIC_KEY;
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
				throw new Error(uploadData.message || 'Image upload failed. Please try again.');
			}

			// 2. Persist avatar server-side with 24h cooldown stamp
			const saveRes = await fetch(`${PUBLIC_API_BASE_URL}/user/avatar`, {
				method: 'PATCH',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({ avatarUrl: uploadData.url })
			});
			const saveData = await saveRes.json().catch(() => ({}));
			if (!saveRes.ok) {
				throw new Error(saveData.error || 'Unable to update avatar.');
			}

			cropImageSrc = null;
			onUpdated(saveData.avatarUrl, saveData.avatarUpdatedAt || new Date().toISOString());
			successMsg = 'Avatar updated successfully.';
			await notifyHaptic(NotificationType.Success);
		} catch (err: unknown) {
			await notifyHaptic(NotificationType.Error);
			errorMsg = err instanceof Error ? err.message : 'Failed to update avatar.';
		} finally {
			isUploading = false;
		}
	}
</script>

<input
	bind:this={fileInputRef}
	type="file"
	accept="image/*"
	onchange={handleBrowserFileChange}
	class="hidden"
/>

<section
	class="flex flex-col items-center rounded-[26px] border border-pink-200/70 bg-white/95 px-5 py-6 text-center shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
>
	<button
		type="button"
		onclick={handlePickAvatar}
		disabled={isUploading}
		aria-label="Change avatar"
		class="group relative h-24 w-24 rounded-full bg-gradient-to-tr from-amber-400 via-[#ff2e93] to-pink-400 p-[3px] shadow-[0_10px_28px_rgba(255,46,147,0.35)] transition active:scale-95 disabled:opacity-60"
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
					<UserRound class="h-10 w-10 text-pink-400/75 dark:text-pink-200/70" />
				</div>
			{/if}
		</div>

		<!-- Camera Badge -->
		<span
			class="absolute right-0 bottom-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] text-white shadow-md transition group-hover:scale-105 dark:border-[#230613]"
		>
			{#if isUploading}
				<Loader2 class="h-4 w-4 animate-spin" />
			{:else}
				<CameraIcon class="h-4 w-4" />
			{/if}
		</span>
	</button>

	<h2 class="mt-3 text-sm font-extrabold text-zinc-900 dark:text-white">My Avatar</h2>

	{#if isLocked}
		<p
			class="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-300"
		>
			<Clock class="h-3 w-3" />
			<span>Next change available in {cooldownText}</span>
		</p>
	{:else}
		<p class="mt-1 text-xs text-zinc-500 dark:text-pink-200/60">
			Tap to change photo (once every 24 hours)
		</p>
	{/if}

	{#if errorMsg}
		<p class="mt-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">{errorMsg}</p>
	{/if}
	{#if successMsg}
		<p class="mt-2.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">{successMsg}</p>
	{/if}
</section>

<!-- Circular Avatar Cropper Modal -->
{#if cropImageSrc}
	<div
		role="dialog"
		aria-modal="true"
		class="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-5 backdrop-blur-md select-none"
	>
		<div
			class="w-full max-w-[350px] rounded-[28px] border border-pink-300/25 bg-[#230613] p-5 text-white shadow-2xl"
		>
			<div class="flex items-center justify-between">
				<h3 class="text-sm font-extrabold">Adjust Profile Photo</h3>
				<button
					type="button"
					disabled={isUploading}
					onclick={() => (cropImageSrc = null)}
					class="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-pink-200"
				>
					<X class="h-4 w-4" />
				</button>
			</div>

			<p class="mt-1 text-[11px] text-pink-200/60">Drag to reposition &bull; Pinch or slide to zoom</p>

			<!-- Circular Viewport -->
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				onpointerdown={handlePointerDown}
				onpointermove={handlePointerMove}
				onpointerup={handlePointerUp}
				onpointercancel={handlePointerUp}
				class="relative mx-auto my-5 h-64 w-64 cursor-grab touch-none overflow-hidden rounded-full border-2 border-[#ff2e93] bg-[#130209] shadow-[0_0_30px_rgba(255,46,147,0.3)] active:cursor-grabbing"
			>
				<img
					bind:this={cropImgElement}
					src={cropImageSrc}
					alt="Crop preview"
					onload={handleCropImageLoad}
					draggable="false"
					style="width: {imgNatural.w * effectiveScale}px; height: {imgNatural.h * effectiveScale}px; transform: translate(calc(-50% + {pan.x}px), calc(-50% + {pan.y}px));"
					class="pointer-events-none absolute top-1/2 left-1/2 max-w-none select-none"
				/>
			</div>

			<!-- Zoom Slider -->
			<div class="flex items-center gap-3 px-2">
				<ZoomOut class="h-4 w-4 shrink-0 text-pink-200/60" />
				<input
					type="range"
					min="1"
					max="3"
					step="0.05"
					value={zoom}
					oninput={(e) => handleZoomChange(Number((e.currentTarget as HTMLInputElement).value))}
					class="h-1.5 w-full cursor-pointer accent-[#ff2e93]"
				/>
				<ZoomIn class="h-4 w-4 shrink-0 text-pink-200/60" />
			</div>

			<div class="mt-5 grid grid-cols-2 gap-3">
				<button
					type="button"
					disabled={isUploading}
					onclick={() => (cropImageSrc = null)}
					class="h-11 rounded-2xl border border-pink-300/20 bg-[#360b1e] text-xs font-bold text-pink-100"
				>
					Cancel
				</button>
				<button
					type="button"
					disabled={isUploading}
					onclick={confirmCropAndSave}
					class="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#ff2e93] to-[#d81b6f] text-xs font-bold text-white shadow-[0_8px_22px_rgba(255,46,147,0.45)] disabled:opacity-60"
				>
					{#if isUploading}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Saving...</span>
					{:else}
						<Check class="h-4 w-4" />
						<span>Save Photo</span>
					{/if}
				</button>
			</div>
		</div>
	</div>
{/if}
