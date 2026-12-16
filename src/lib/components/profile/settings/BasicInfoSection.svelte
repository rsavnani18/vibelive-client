<script lang="ts">
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth } from '#lib/firebase';
	import EditTextDialog from '#lib/components/profile/settings/EditTextDialog.svelte';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import { Check, ChevronRight, Copy, Lock, Mars, Venus } from '@lucide/svelte';

	const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
	const DAY_MS = 24 * 60 * 60 * 1000;

	let {
		userId = '',
		username = '',
		gender = '',
		birthYear = 0,
		city = '',
		bio = '',
		usernameUpdatedAt = null,
		bioUpdatedAt = null,
		onUsernameUpdated,
		onBioUpdated
	}: {
		userId?: string;
		username?: string;
		gender?: string;
		birthYear?: number;
		city?: string;
		bio?: string;
		usernameUpdatedAt?: string | null;
		bioUpdatedAt?: string | null;
		onUsernameUpdated: (nextName: string, updatedAt: string) => void;
		onBioUpdated: (nextBio: string, updatedAt: string) => void;
	} = $props();

	let copied = $state(false);
	let showNameDialog = $state(false);
	let showBioDialog = $state(false);
	let inlineNotice = $state('');

	const currentYear = new Date().getFullYear();
	let age = $derived(birthYear >= 1920 ? currentYear - birthYear : null);
	let isFemale = $derived(gender.toLowerCase() === 'female');
	let isMale = $derived(gender.toLowerCase() === 'male');

	function formatRemaining(isoDate: string | null, windowMs: number): string {
		if (!isoDate) return '';
		const last = new Date(isoDate).getTime();
		if (Number.isNaN(last)) return '';
		const diff = last + windowMs - Date.now();
		if (diff <= 0) return '';
		const days = Math.floor(diff / 86400000);
		const hrs = Math.floor((diff % 86400000) / 3600000);
		const mins = Math.ceil((diff % 3600000) / 60000);
		if (days > 0) return `${days}d ${hrs}h`;
		if (hrs > 0) return `${hrs}h ${mins}m`;
		return `${mins}m`;
	}

	let nameCooldown = $derived(formatRemaining(usernameUpdatedAt, WEEK_MS));
	let bioCooldown = $derived(formatRemaining(bioUpdatedAt, DAY_MS));

	async function tapHaptic(style: ImpactStyle = ImpactStyle.Light) {
		try {
			await Haptics.impact({ style });
		} catch {}
	}

	async function handleCopyId() {
		if (!userId) return;
		await tapHaptic();
		try {
			await navigator.clipboard.writeText(userId);
			copied = true;
			setTimeout(() => {
				copied = false;
			}, 1800);
		} catch {}
	}

	async function openNameEditor() {
		inlineNotice = '';
		if (nameCooldown) {
			inlineNotice = `Nick name can be updated once a week. Next change in ${nameCooldown}.`;
			try {
				await Haptics.notification({ type: NotificationType.Warning });
			} catch {}
			return;
		}
		await tapHaptic();
		showNameDialog = true;
	}

	async function openBioEditor() {
		inlineNotice = '';
		if (bioCooldown) {
			inlineNotice = `Self introduction can be updated once every 24 hours. Next change in ${bioCooldown}.`;
			try {
				await Haptics.notification({ type: NotificationType.Warning });
			} catch {}
			return;
		}
		await tapHaptic();
		showBioDialog = true;
	}

	async function saveUsername(nextValue: string) {
		const currentUser = auth.currentUser;
		if (!currentUser) throw new Error('Session expired. Please login again.');

		const idToken = await currentUser.getIdToken();
		const res = await fetch(`${PUBLIC_API_BASE_URL}/user/username`, {
			method: 'PATCH',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${idToken}`
			},
			body: JSON.stringify({ username: nextValue })
		});

		const data = await res.json().catch(() => ({}));
		if (!res.ok) {
			throw new Error(data.error || 'Failed to update nick name.');
		}

		onUsernameUpdated(data.username, data.usernameUpdatedAt || new Date().toISOString());
		try {
			await Haptics.notification({ type: NotificationType.Success });
		} catch {}
	}

	async function saveBio(nextValue: string) {
		const currentUser = auth.currentUser;
		if (!currentUser) throw new Error('Session expired. Please login again.');

		const idToken = await currentUser.getIdToken();
		const res = await fetch(`${PUBLIC_API_BASE_URL}/user/bio`, {
			method: 'PATCH',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${idToken}`
			},
			body: JSON.stringify({ bio: nextValue })
		});

		const data = await res.json().catch(() => ({}));
		if (!res.ok) {
			throw new Error(data.error || 'Failed to update self introduction.');
		}

		onBioUpdated(data.bio, data.bioUpdatedAt || new Date().toISOString());
		try {
			await Haptics.notification({ type: NotificationType.Success });
		} catch {}
	}
</script>

<section class="space-y-2">
	<h3
		class="px-1.5 text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/50"
	>
		Basic Info
	</h3>

	{#if inlineNotice}
		<div
			class="rounded-2xl border border-amber-400/35 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
		>
			{inlineNotice}
		</div>
	{/if}

	<div
		class="divide-y divide-pink-100 overflow-hidden rounded-[24px] border border-pink-200/70 bg-white/95 shadow-[0_12px_32px_rgba(255,46,147,0.08)] backdrop-blur-xl dark:divide-pink-300/10 dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
	>
		<!-- 1. User ID (Locked + Copy) -->
		<div class="flex items-center justify-between px-4 py-3.5">
			<span class="text-sm font-semibold text-zinc-800 dark:text-pink-100/90">ID</span>
			<div class="flex items-center gap-2">
				<span class="font-mono text-sm font-bold tracking-wider text-zinc-600 dark:text-pink-200/80">
					{userId}
				</span>
				<button
					type="button"
					onclick={handleCopyId}
					class="inline-flex items-center gap-1 rounded-full bg-pink-100 px-2.5 py-1 text-[11px] font-bold text-[#ff2e93] transition active:scale-90 dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]"
				>
					{#if copied}
						<Check class="h-3 w-3 text-emerald-500 dark:text-emerald-400" />
						<span>Copied</span>
					{:else}
						<Copy class="h-3 w-3" />
						<span>Copy</span>
					{/if}
				</button>
			</div>
		</div>

		<!-- 2. Nick Name (Editable 1/week) -->
		<button
			type="button"
			onclick={openNameEditor}
			class="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
		>
			<div class="shrink-0">
				<span class="text-sm font-semibold text-zinc-800 dark:text-pink-100/90">Nick Name</span>
				{#if nameCooldown}
					<p class="text-[10px] font-medium text-amber-600 dark:text-amber-300">
						Locked &bull; {nameCooldown}
					</p>
				{/if}
			</div>

			<div class="flex min-w-0 items-center gap-1.5">
				<span class="truncate text-sm font-bold text-zinc-900 dark:text-white">
					{username}
				</span>
				<ChevronRight class="h-4 w-4 shrink-0 text-zinc-400 dark:text-pink-200/45" />
			</div>
		</button>

		<!-- 3. Gender (Locked Preview with Blue Up / Pink Down Arrow + Text) -->
		<div class="flex items-center justify-between px-4 py-3.5">
			<span class="text-sm font-semibold text-zinc-800 dark:text-pink-100/90">Gender</span>
			<div class="flex items-center gap-2">
				{#if isMale}
					<span
						class="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-bold text-sky-600 dark:bg-sky-500/20 dark:text-sky-300"
					>
						<Mars class="h-3.5 w-3.5 stroke-[2.5]" />
						<span>Male</span>
					</span>
				{:else if isFemale}
					<span
						class="inline-flex items-center gap-1 rounded-full bg-pink-500/15 px-2.5 py-0.5 text-xs font-bold text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]"
					>
						<Venus class="h-3.5 w-3.5 stroke-[2.5]" />
						<span>Female</span>
					</span>
				{/if}
				<Lock class="h-3.5 w-3.5 text-zinc-300 dark:text-pink-200/30" />
			</div>
		</div>

		<!-- 4. Age (Locked) -->
		{#if age}
			<div class="flex items-center justify-between px-4 py-3.5">
				<span class="text-sm font-semibold text-zinc-800 dark:text-pink-100/90">Age</span>
				<div class="flex items-center gap-2">
					<span class="text-sm font-semibold text-zinc-600 dark:text-pink-200/75">{age}</span>
					<Lock class="h-3.5 w-3.5 text-zinc-300 dark:text-pink-200/30" />
				</div>
			</div>
		{/if}

		<!-- 5. Region (City from last GPS sync - Locked & Non-Clickable) -->
		<div class="flex items-center justify-between px-4 py-3.5">
			<span class="text-sm font-semibold text-zinc-800 dark:text-pink-100/90">Region</span>
			<div class="flex items-center gap-2">
				<span class="text-sm font-semibold text-zinc-600 dark:text-pink-200/75">
					{city || 'Not detected'}
				</span>
				<Lock class="h-3.5 w-3.5 text-zinc-300 dark:text-pink-200/30" />
			</div>
		</div>

		<!-- 6. Language (Locked English) -->
		<div class="flex items-center justify-between px-4 py-3.5">
			<span class="text-sm font-semibold text-zinc-800 dark:text-pink-100/90">Language</span>
			<div class="flex items-center gap-2">
				<span class="text-sm font-semibold text-zinc-600 dark:text-pink-200/75">English</span>
				<Lock class="h-3.5 w-3.5 text-zinc-300 dark:text-pink-200/30" />
			</div>
		</div>

		<!-- 7. Self Introduction / Bio (Editable 1/day) -->
		<button
			type="button"
			onclick={openBioEditor}
			class="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-pink-50/70 active:scale-[0.99] dark:hover:bg-white/5"
		>
			<div class="shrink-0">
				<span class="text-sm font-semibold text-zinc-800 dark:text-pink-100/90"
					>Self Introduction</span
				>
				{#if bioCooldown}
					<p class="text-[10px] font-medium text-amber-600 dark:text-amber-300">
						Locked &bull; {bioCooldown}
					</p>
				{/if}
			</div>

			<div class="flex min-w-0 items-center gap-1.5">
				<span class="truncate text-xs font-medium text-zinc-500 dark:text-pink-200/70">
					{bio?.trim() || 'Add a short intro...'}
				</span>
				<ChevronRight class="h-4 w-4 shrink-0 text-zinc-400 dark:text-pink-200/45" />
			</div>
		</button>
	</div>
</section>

<EditTextDialog
	bind:open={showNameDialog}
	title="Edit Nick Name"
	subtitle="You can update your nick name once every 7 days (2–20 characters)."
	initialValue={username}
	placeholder="Enter your nick name"
	minLength={2}
	maxLength={20}
	onSave={saveUsername}
/>

<EditTextDialog
	bind:open={showBioDialog}
	title="Self Introduction"
	subtitle="You can update your bio once every 24 hours (max 150 characters)."
	initialValue={bio}
	placeholder="Write something about yourself..."
	minLength={0}
	maxLength={150}
	multiline={true}
	onSave={saveBio}
/>
