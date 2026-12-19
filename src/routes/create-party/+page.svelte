<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { apiFetch } from '#lib/apiConfig';
	import { isNativeApp, logoutUser } from '#lib/auth';
	import { auth, db } from '#lib/firebase';
	import {
		PARTY_ADMIN_SOFA_SRC,
		PARTY_MAX_IMAGE_BYTES,
		PARTY_SOFA_SRC,
		compressPartyThumbnailFile,
		isPartyRoomStaleClient,
		isValidPartyImageFile,
		parsePartyRoom,
		setPendingPartyHandoff,
		uploadPartyThumbnail,
		type PartyRoom
	} from '#lib/party';
	import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import { onAuthStateChanged } from 'firebase/auth';
	import { doc, getDoc } from 'firebase/firestore';
	import { ChevronLeft, FolderOpen, Loader2, Plus } from '@lucide/svelte';

	interface BasicUser {
		uid: string;
		userId: string;
		username: string;
		avatarUrl: string;
		isProfileComplete: boolean;
		isBlocked: boolean;
	}

	let user = $state<BasicUser | null>(null);
	let existingRoom = $state<PartyRoom | null>(null);
	let isLoading = $state(true);

	let thumbnailUrl = $state('');
	let thumbPreviewFailed = $state(false);
	let seatLayout = $state<6 | 9>(6);
	let isUploadingThumb = $state(false);
	let isStarting = $state(false);
	let errorMsg = $state('');
	let showFilesFallback = $state(false);
	let missingThumbShake = $state(false);
	let adminSofaFailed = $state(false);

	let fileInputRef = $state<HTMLInputElement | null>(null);
	let filesFallbackInputRef = $state<HTMLInputElement | null>(null);
	let useNativePicker = $derived(isNativeApp());

	let isRoomActive = $derived(
		Boolean(existingRoom?.isActive && !isPartyRoomStaleClient(existingRoom))
	);
	let guestPreviewSeats = $derived(
		seatLayout === 9 ? [2, 3, 4, 5, 6, 7, 8, 9] : [1, 2, 3, 4, 5, 6]
	);

	function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {});
	}

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {});
	}

	async function loadInitialState() {
		isLoading = true;
		errorMsg = '';

		const firebaseUser = auth.currentUser;
		if (!firebaseUser) {
			await goto('/login', { replace: true });
			return;
		}

		try {
			const idToken = await firebaseUser.getIdToken();
			const res = await apiFetch('/auth/sync', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				}
			});
			const data = await res.json().catch(() => ({}));

			if (res.status === 401 || res.status === 403 || data?.user?.isBlocked) {
				await logoutUser();
				await goto('/login', { replace: true });
				return;
			}
			if (!res.ok || !data?.user) {
				throw new Error(data.error || 'Unable to load account.');
			}
			if (!data.user.isProfileComplete) {
				await goto('/onboarding', { replace: true });
				return;
			}

			user = data.user;

			const roomSnap = await getDoc(doc(db, 'party_rooms', data.user.userId));
			if (roomSnap.exists()) {
				const parsed = parsePartyRoom(
					roomSnap.id,
					roomSnap.data() as Record<string, unknown>
				);
				if (parsed.isActive && isPartyRoomStaleClient(parsed)) {
					parsed.isActive = false;
					void apiFetch('/party/verify-or-close', {
						method: 'POST',
						headers: {
							'Content-Type': 'application/json',
							Authorization: `Bearer ${idToken}`
						},
						body: JSON.stringify({ roomId: parsed.roomId })
					}).catch(() => {});
				}
				existingRoom = parsed;
				if (parsed.thumbnailUrl) {
					thumbnailUrl = parsed.thumbnailUrl;
					thumbPreviewFailed = false;
				}
				seatLayout = parsed.seatLayout;
			}
		} catch (err: unknown) {
			errorMsg = err instanceof Error ? err.message : 'Unable to load room setup.';
		} finally {
			isLoading = false;
		}
	}

	onMount(() => {
		const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
			unsub();
			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}
			await loadInitialState();
		});
		return () => unsub();
	});

	function resetFileInputs() {
		if (fileInputRef) fileInputRef.value = '';
		if (filesFallbackInputRef) filesFallbackInputRef.value = '';
	}

	async function processAndUploadThumbnail(source: File | string) {
		if (!user || isUploadingThumb) return;
		isUploadingThumb = true;
		errorMsg = '';
		showFilesFallback = false;
		missingThumbShake = false;

		const prevThumb = thumbnailUrl;

		try {
			const { blob, ext, needsCdnTransform } = await compressPartyThumbnailFile(source);
			const uploadedUrl = await uploadPartyThumbnail(blob, ext, needsCdnTransform);
			thumbnailUrl = uploadedUrl;
			thumbPreviewFailed = false;

			const currentUser = auth.currentUser;
			if (currentUser) {
				const idToken = await currentUser.getIdToken();
				const draftRes = await apiFetch('/party/draft', {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						Authorization: `Bearer ${idToken}`
					},
					body: JSON.stringify({
						thumbnailUrl: uploadedUrl,
						seatLayout
					})
				});
				const draftData = await draftRes.json().catch(() => ({}));
				if (!draftRes.ok) {
					throw new Error(draftData.error || 'Failed to save thumbnail.');
				}
				if (draftData?.room) {
					existingRoom = parsePartyRoom(
						String(draftData.room.roomId || user.userId),
						draftData.room as Record<string, unknown>
					);
				}
			}

			notifyHaptic(NotificationType.Success);
		} catch (err: unknown) {
			thumbnailUrl = prevThumb;
			const msg = err instanceof Error ? err.message : 'Thumbnail upload failed.';
			errorMsg = msg;
			if (!useNativePicker && /NotReadableError|could not read/i.test(msg)) {
				showFilesFallback = true;
			}
			notifyHaptic(NotificationType.Error);
		} finally {
			isUploadingThumb = false;
			resetFileInputs();
		}
	}

	async function openNativePicker() {
		if (isUploadingThumb || isStarting) return;
		errorMsg = '';
		tapHaptic(ImpactStyle.Light);

		try {
			await Camera.requestPermissions({ permissions: ['photos', 'camera'] });
			const photo = await Camera.getPhoto({
				quality: 90,
				allowEditing: false,
				resultType: CameraResultType.DataUrl,
				source: CameraSource.Prompt
			});
			if (photo.dataUrl && photo.dataUrl.startsWith('data:image/')) {
				await processAndUploadThumbnail(photo.dataUrl);
			}
		} catch {
			// User cancelled
		}
	}

	function handleBrowserFileChange(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		const file = target.files?.[0];
		if (!file || isUploadingThumb || isStarting) {
			resetFileInputs();
			return;
		}

		if (!isValidPartyImageFile(file)) {
			errorMsg = 'Please select a valid image file.';
			resetFileInputs();
			return;
		}
		if (file.size > PARTY_MAX_IMAGE_BYTES) {
			errorMsg = 'Image must be under 10 MB.';
			resetFileInputs();
			return;
		}

		// Start synchronous FileReader inside the change event tick BEFORE mutating DOM/state
		// (prevents Chrome Android from revoking temporary content:// permissions)
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
				void processAndUploadThumbnail(reader.result);
			} else {
				void processAndUploadThumbnail(file);
			}
		};
		reader.onerror = () => {
			void processAndUploadThumbnail(file);
		};
		try {
			reader.readAsDataURL(file);
		} catch {
			void processAndUploadThumbnail(file);
		}
	}

	function selectLayout(layout: 6 | 9) {
		if (seatLayout === layout) return;
		if (isRoomActive) {
			errorMsg = 'End live room to change layout.';
			notifyHaptic(NotificationType.Warning);
			return;
		}
		errorMsg = '';
		seatLayout = layout;
		tapHaptic(ImpactStyle.Light);
	}

	async function handleLetsParty() {
		if (isStarting || isUploadingThumb || !user) return;
		errorMsg = '';

		if (!thumbnailUrl) {
			missingThumbShake = true;
			notifyHaptic(NotificationType.Error);
			setTimeout(() => {
				missingThumbShake = false;
			}, 450);
			return;
		}

		isStarting = true;
		tapHaptic(ImpactStyle.Medium);

		try {
			const currentUser = auth.currentUser;
			if (!currentUser) {
				await goto('/login', { replace: true });
				return;
			}

			const idToken = await currentUser.getIdToken();
			const res = await apiFetch('/party/start', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({
					thumbnailUrl,
					seatLayout
				})
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok || !data?.room || !data?.zego) {
				throw new Error(data.error || 'Unable to start party room.');
			}

			const parsedRoom = parsePartyRoom(
				String(data.room.roomId || user.userId),
				data.room as Record<string, unknown>
			);

			setPendingPartyHandoff({
				room: parsedRoom,
				zego: data.zego,
				serverTimeMs: Number(data.serverTimeMs || Date.now()),
				resumed: Boolean(data.resumed)
			});

			notifyHaptic(NotificationType.Success);
			await goto(`/party/${parsedRoom.roomId}`, { replace: true });
		} catch (err: unknown) {
			errorMsg = err instanceof Error ? err.message : 'Unable to start party room.';
			notifyHaptic(NotificationType.Error);
		} finally {
			isStarting = false;
		}
	}

	function handleBack() {
		tapHaptic(ImpactStyle.Light);
		void goto('/home');
	}
</script>

<div
	class="relative flex min-h-dvh w-full flex-col overflow-x-hidden bg-[#f8f5fb] px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
>
	<!-- Ambient Glow (Dark Mode) -->
	<div
		class="pointer-events-none fixed top-12 left-1/2 hidden h-64 w-64 -translate-x-1/2 rounded-full bg-[#ff2e93]/18 blur-[75px] dark:block"
	></div>

	<!-- Primary Browser Picker (explicit MIME/extensions avoid Android Chrome Photo Picker NotReadableError; never disabled during read) -->
	<input
		id="party-thumb-input"
		bind:this={fileInputRef}
		type="file"
		accept=".jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif"
		class="sr-only"
		onchange={handleBrowserFileChange}
	/>

	<!-- Fallback System Files Picker (no accept filter forces Android DocumentsUI) -->
	<input
		id="party-thumb-files-input"
		bind:this={filesFallbackInputRef}
		type="file"
		class="sr-only"
		onchange={handleBrowserFileChange}
	/>

	<!-- Minimal Top Back Button -->
	<header class="relative z-10 mx-auto flex w-full max-w-[420px] items-center">
		<button
			type="button"
			onclick={handleBack}
			aria-label="Back"
			class="flex h-10 w-10 items-center justify-center rounded-full border border-pink-200/80 bg-white/95 text-zinc-800 shadow-sm backdrop-blur-md transition active:scale-95 dark:border-pink-300/20 dark:bg-white/8 dark:text-white"
		>
			<ChevronLeft class="h-5 w-5" />
		</button>
	</header>

	<main
		class="relative z-10 mx-auto flex w-full max-w-[420px] flex-1 flex-col items-center justify-center gap-6 py-4"
	>
		{#if isLoading}
			<!-- Skeleton State -->
			<div
				class="h-44 w-44 animate-pulse rounded-[26px] border border-pink-200/70 bg-white/90 dark:border-pink-300/15 dark:bg-white/8"
			></div>
			<div class="grid w-full grid-cols-2 gap-3">
				<div class="h-12 animate-pulse rounded-2xl bg-pink-200/55 dark:bg-white/10"></div>
				<div class="h-12 animate-pulse rounded-2xl bg-pink-200/55 dark:bg-white/10"></div>
			</div>
			<div
				class="h-52 w-full animate-pulse rounded-[26px] border border-pink-200/70 bg-white/85 dark:border-pink-300/12 dark:bg-white/6"
			></div>
			<div class="h-13 w-full animate-pulse rounded-full bg-pink-200/65 dark:bg-white/12"></div>
		{:else}
			<!-- Square Thumbnail Picker (+ Icon Only) -->
			{#snippet thumbInner()}
				{#if thumbnailUrl && !thumbPreviewFailed}
					<img
						src={thumbnailUrl}
						alt=""
						draggable="false"
						onerror={() => (thumbPreviewFailed = true)}
						class="h-full w-full object-cover"
					/>
					<div
						class="absolute right-2.5 bottom-2.5 flex h-8 w-8 items-center justify-center rounded-full border border-white/40 bg-black/55 backdrop-blur-sm"
					>
						<Plus class="h-4 w-4 text-white" />
					</div>
				{:else}
					<div class="flex h-full w-full items-center justify-center">
						<Plus class="h-11 w-11 text-pink-400/80 dark:text-pink-200/75" strokeWidth={1.8} />
					</div>
				{/if}

				{#if isUploadingThumb}
					<div
						class="absolute inset-0 flex items-center justify-center bg-black/55 backdrop-blur-[2px]"
					>
						<Loader2 class="h-7 w-7 animate-spin text-[#ff4da6]" />
					</div>
				{/if}
			{/snippet}

			{#if useNativePicker}
				<button
					type="button"
					onclick={openNativePicker}
					disabled={isUploadingThumb || isStarting}
					aria-label="Upload room thumbnail"
					class="relative h-44 w-44 overflow-hidden rounded-[26px] border-2 bg-white/95 shadow-[0_14px_34px_rgba(255,46,147,0.12)] transition-all active:scale-95 dark:bg-[#230613]/92 dark:shadow-[0_18px_42px_rgba(0,0,0,0.5)] {missingThumbShake
						? 'animate-shake border-rose-500 ring-2 ring-rose-400/50'
						: thumbnailUrl && !thumbPreviewFailed
							? 'border-pink-300/70 dark:border-pink-300/40'
							: 'border-dashed border-pink-300 hover:border-[#ff2e93] dark:border-pink-300/40'}"
				>
					{@render thumbInner()}
				</button>
			{:else}
				<label
					for="party-thumb-input"
					aria-label="Upload room thumbnail"
					class="relative block h-44 w-44 overflow-hidden rounded-[26px] border-2 bg-white/95 shadow-[0_14px_34px_rgba(255,46,147,0.12)] transition-all active:scale-95 dark:bg-[#230613]/92 dark:shadow-[0_18px_42px_rgba(0,0,0,0.5)] {isUploadingThumb ||
					isStarting
						? 'pointer-events-none opacity-85'
						: 'cursor-pointer'} {missingThumbShake
						? 'animate-shake border-rose-500 ring-2 ring-rose-400/50'
						: thumbnailUrl && !thumbPreviewFailed
							? 'border-pink-300/70 dark:border-pink-300/40'
							: 'border-dashed border-pink-300 hover:border-[#ff2e93] dark:border-pink-300/40'}"
				>
					{@render thumbInner()}
				</label>
			{/if}

			<!-- Seat Layout Toggle: [ 6 Seats ] [ 9 Seats ] -->
			<div class="grid w-full grid-cols-2 gap-3">
				<button
					type="button"
					onclick={() => selectLayout(6)}
					class="h-12 rounded-2xl border text-sm font-extrabold tracking-wide transition-all active:scale-[0.97] {seatLayout === 6
						? 'border-[#ff2e93] bg-gradient-to-r from-[#ff2e93]/14 to-[#d81b6f]/10 text-[#d81b6f] shadow-[0_6px_18px_rgba(255,46,147,0.18)] dark:border-[#ff4da6] dark:from-[#ff2e93]/30 dark:to-[#d81b6f]/20 dark:text-white dark:shadow-[0_0_20px_rgba(255,46,147,0.3)]'
						: 'border-pink-200/80 bg-white/95 text-zinc-500 shadow-sm dark:border-pink-300/18 dark:bg-[#230613]/75 dark:text-pink-200/65'} {isRoomActive &&
					seatLayout !== 6
						? 'opacity-45'
						: ''}"
				>
					6 Seats
				</button>

				<button
					type="button"
					onclick={() => selectLayout(9)}
					class="h-12 rounded-2xl border text-sm font-extrabold tracking-wide transition-all active:scale-[0.97] {seatLayout === 9
						? 'border-[#ff2e93] bg-gradient-to-r from-[#ff2e93]/14 to-[#d81b6f]/10 text-[#d81b6f] shadow-[0_6px_18px_rgba(255,46,147,0.18)] dark:border-[#ff4da6] dark:from-[#ff2e93]/30 dark:to-[#d81b6f]/20 dark:text-white dark:shadow-[0_0_20px_rgba(255,46,147,0.3)]'
						: 'border-pink-200/80 bg-white/95 text-zinc-500 shadow-sm dark:border-pink-300/18 dark:bg-[#230613]/75 dark:text-pink-200/65'} {isRoomActive &&
					seatLayout !== 9
						? 'opacity-45'
						: ''}"
				>
					9 Seats
				</button>
			</div>

			<!-- Live Sofa Layout Preview -->
			<div
				class="w-full rounded-[26px] border border-pink-200/70 bg-white/95 p-4 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
			>
				{#if seatLayout === 9}
					<!-- 9-Seat Preview: Enlarged Owner Seat 1 Above Two 4-Seat Rows -->
					<div class="flex flex-col items-center gap-3">
						<div class="relative flex flex-col items-center">
							<img
								src={adminSofaFailed ? PARTY_SOFA_SRC : PARTY_ADMIN_SOFA_SRC}
								alt=""
								draggable="false"
								onerror={() => (adminSofaFailed = true)}
								class="h-16 w-16 object-contain drop-shadow-[0_6px_14px_rgba(255,190,60,0.32)]"
							/>
							<span
								class="absolute -bottom-1 rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] leading-none font-black text-[#2a0a18]"
							>
								1
							</span>
						</div>

						<div class="grid w-full grid-cols-4 gap-x-2 gap-y-3 pt-1">
							{#each guestPreviewSeats as seatNum (seatNum)}
								<div class="relative flex flex-col items-center">
									<img
										src={PARTY_SOFA_SRC}
										alt=""
										draggable="false"
										class="h-12 w-12 object-contain drop-shadow-[0_4px_10px_rgba(168,85,247,0.3)]"
									/>
									<span
										class="mt-0.5 text-[10px] font-bold text-zinc-500 tabular-nums dark:text-pink-200/70"
									>
										{seatNum}
									</span>
								</div>
							{/each}
						</div>
					</div>
				{:else}
					<!-- 6-Seat Preview: Two 3-Seat Rows (All sofa.webp) -->
					<div class="grid w-full grid-cols-3 gap-x-3 gap-y-4 py-2">
						{#each guestPreviewSeats as seatNum (seatNum)}
							<div class="relative flex flex-col items-center">
								<img
									src={PARTY_SOFA_SRC}
									alt=""
									draggable="false"
									class="h-14 w-14 object-contain drop-shadow-[0_5px_12px_rgba(168,85,247,0.32)]"
								/>
								<span
									class="mt-0.5 text-[10px] font-bold tabular-nums {seatNum === 1
										? 'text-amber-500 dark:text-amber-300'
										: 'text-zinc-500 dark:text-pink-200/70'}"
								>
									{seatNum}
								</span>
							</div>
						{/each}
					</div>
				{/if}
			</div>

			{#if errorMsg}
				<div class="flex flex-col items-center gap-2 px-2 text-center">
					<p class="text-xs font-medium break-words text-rose-600 dark:text-rose-300">
						{errorMsg}
					</p>
					{#if showFilesFallback && !useNativePicker}
						<label
							for="party-thumb-files-input"
							class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-pink-300 bg-white px-3.5 py-1.5 text-xs font-bold text-[#d81b6f] shadow-xs active:scale-95 dark:border-pink-300/30 dark:bg-white/10 dark:text-pink-200"
						>
							<FolderOpen class="h-3.5 w-3.5" />
							<span>Choose from Files</span>
						</label>
					{/if}
				</div>
			{/if}

			<!-- Primary Start / Resume Button -->
			<button
				type="button"
				onclick={handleLetsParty}
				disabled={isStarting || isUploadingThumb}
				class="inline-flex h-13 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#c920a8] text-sm font-extrabold tracking-[0.08em] text-white shadow-[0_12px_30px_rgba(255,46,147,0.38),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
			>
				{#if isStarting}
					<Loader2 class="h-4 w-4 animate-spin" />
					<span>Starting...</span>
				{:else}
					<span>Let's Party</span>
				{/if}
			</button>
		{/if}
	</main>
</div>

<style>
	@keyframes shake {
		0%,
		100% {
			transform: translateX(0);
		}
		20%,
		60% {
			transform: translateX(-6px);
		}
		40%,
		80% {
			transform: translateX(6px);
		}
	}

	.animate-shake {
		animation: shake 0.36s ease-in-out;
	}
</style>
