<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth } from '#lib/firebase';
	import { logoutUser } from '#lib/auth';
	import { userIdSchema } from '#lib/schemas/auth';
	import type { BackendBadgeStyle } from '#lib/stores/levelBadges.svelte';
	import AvatarFrame from '#lib/components/profile/AvatarFrame.svelte';
	import LevelPill from '#lib/components/profile/LevelPill.svelte';
	import { onAuthStateChanged } from 'firebase/auth';
	import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
	import {
		ArrowLeft,
		Check,
		ChevronRight,
		Clock,
		IdCard,
		Loader2,
		Mars,
		Search,
		UserPlus,
		UserX,
		Venus,
		X
	} from '@lucide/svelte';

	interface SearchUser {
		uid: string;
		userId: string;
		username: string;
		avatarUrl: string;
		gender: 'male' | 'female' | string;
		age: number;
		levelType: 'charm' | 'rich';
		level: number;
		badgeStyle?: BackendBadgeStyle | null;
		isFollowing: boolean;
		isSelf: boolean;
	}

	const HISTORY_STORAGE_KEY = 'vibelive_id_search_history';
	const MAX_HISTORY_ITEMS = 8;

	let isCheckingAuth = $state(true);
	let query = $state('');
	let lastSearchedQuery = $state('');
	let hasSearched = $state(false);
	let isSearching = $state(false);
	let isUpdatingFollow = $state(false);

	let result = $state<SearchUser | null>(null);
	let errorMsg = $state('');
	let history = $state<string[]>([]);
	let inputRef = $state<HTMLInputElement | null>(null);

	let showingResultsForCurrentQuery = $derived(
		hasSearched && lastSearchedQuery !== '' && query === lastSearchedQuery
	);

	let resultBadgeKind = $derived<'charm' | 'rich'>(
		result?.gender?.toLowerCase() === 'female' ? 'charm' : 'rich'
	);

	function triggerHaptic(style: ImpactStyle = ImpactStyle.Light) {
		void Haptics.impact({ style }).catch(() => {
			// Browser fallback
		});
	}

	function notifyHaptic(type: NotificationType) {
		void Haptics.notification({ type }).catch(() => {
			// Browser fallback
		});
	}

	function loadHistory() {
		try {
			const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
			if (!raw) return;
			const parsed = JSON.parse(raw);
			if (Array.isArray(parsed)) {
				history = parsed
					.filter((item): item is string => typeof item === 'string' && /^\d{9}$/.test(item))
					.slice(0, MAX_HISTORY_ITEMS);
			}
		} catch {
			history = [];
		}
	}

	function saveHistory(next: string[]) {
		history = next;
		try {
			localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
		} catch {
			// Ignore storage quota errors
		}
	}

	function addToHistory(id: string) {
		const filtered = history.filter((item) => item !== id);
		saveHistory([id, ...filtered].slice(0, MAX_HISTORY_ITEMS));
	}

	function clearHistory() {
		triggerHaptic(ImpactStyle.Light);
		saveHistory([]);
	}

	onMount(() => {
		loadHistory();

		const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
			unsubscribe();
			if (!firebaseUser) {
				await goto('/login', { replace: true });
				return;
			}
			isCheckingAuth = false;
			setTimeout(() => inputRef?.focus(), 60);
		});

		return () => unsubscribe();
	});

	function blockNonDigitsBeforeInput(e: InputEvent) {
		if (e.data && /\D/.test(e.data)) {
			e.preventDefault();
		}
	}

	function handleQueryInput(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		const cleaned = target.value.replace(/\D/g, '').slice(0, 9);
		query = cleaned;
		target.value = cleaned;
		errorMsg = '';

		if (cleaned !== lastSearchedQuery) {
			hasSearched = false;
			result = null;
		}
	}

	function handleClearInput() {
		triggerHaptic(ImpactStyle.Light);
		query = '';
		lastSearchedQuery = '';
		hasSearched = false;
		result = null;
		errorMsg = '';
		inputRef?.focus();
	}

	function handleCancelSearch() {
		triggerHaptic(ImpactStyle.Light);
		query = '';
		lastSearchedQuery = '';
		hasSearched = false;
		result = null;
		errorMsg = '';
		inputRef?.focus();
	}

	function handleBack() {
		triggerHaptic(ImpactStyle.Light);
		void goto('/home', { replace: true });
	}

	async function executeSearch(targetId?: string) {
		if (isSearching) return;

		const idToSearch = (targetId ?? query).replace(/\D/g, '').slice(0, 9);
		query = idToSearch;
		errorMsg = '';

		const parsed = userIdSchema.safeParse(idToSearch);
		if (!parsed.success) {
			errorMsg = parsed.error.issues[0]?.message || 'Please enter a valid 9-digit User ID.';
			notifyHaptic(NotificationType.Error);
			return;
		}

		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		isSearching = true;
		inputRef?.blur();
		triggerHaptic(ImpactStyle.Medium);

		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(
				`${PUBLIC_API_BASE_URL}/users/search?userId=${encodeURIComponent(idToSearch)}`,
				{
					method: 'GET',
					headers: {
						Authorization: `Bearer ${idToken}`
					}
				}
			);

			const data = await res.json().catch(() => ({}));
			if (res.status === 403 && data?.code === 'ACCOUNT_SUSPENDED') {
				await logoutUser();
				await goto('/login?suspended=1', { replace: true });
				return;
			}
			if (res.status === 401 || res.status === 403) {
				await logoutUser();
				await goto('/login', { replace: true });
				return;
			}
			if (!res.ok) {
				throw new Error(data.error || 'Unable to complete search.');
			}

			lastSearchedQuery = idToSearch;
			hasSearched = true;
			addToHistory(idToSearch);

			if (data.found && data.user) {
				result = data.user as SearchUser;
			} else {
				result = null;
			}
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			errorMsg = err instanceof Error ? err.message : 'Search failed. Please try again.';
		} finally {
			isSearching = false;
		}
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			void executeSearch();
		}
	}

	function handleOpenPublicProfile(user: SearchUser) {
		triggerHaptic(ImpactStyle.Light);
		if (user.isSelf) {
			void goto('/profile/my-profile');
			return;
		}
		void goto(`/u/${encodeURIComponent(user.userId)}`);
	}

	async function handleToggleFollow(e: MouseEvent) {
		e.stopPropagation();
		if (!result || result.isSelf || isUpdatingFollow) return;

		const currentUser = auth.currentUser;
		if (!currentUser) {
			await goto('/login', { replace: true });
			return;
		}

		const nextFollowState = !result.isFollowing;
		isUpdatingFollow = true;
		errorMsg = '';
		triggerHaptic(ImpactStyle.Light);

		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(
				`${PUBLIC_API_BASE_URL}/users/${encodeURIComponent(result.uid)}/follow`,
				{
					method: nextFollowState ? 'POST' : 'DELETE',
					headers: {
						Authorization: `Bearer ${idToken}`
					}
				}
			);

			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || 'Unable to update follow status.');
			}

			result = {
				...result,
				isFollowing: Boolean(data.isFollowing)
			};

			notifyHaptic(NotificationType.Success);
		} catch (err: unknown) {
			notifyHaptic(NotificationType.Error);
			errorMsg = err instanceof Error ? err.message : 'Action failed. Please try again.';
		} finally {
			isUpdatingFollow = false;
		}
	}
</script>

{#if isCheckingAuth}
	<div
		class="flex h-dvh w-full items-center justify-center bg-[#f8f5fb] text-zinc-900 dark:bg-[radial-gradient(circle_at_50%_18%,#5b1030_0%,#2d0717_48%,#130209_100%)] dark:text-white"
	>
		<Loader2 class="h-6 w-6 animate-spin text-[#ff2e93]" />
	</div>
{:else}
	<div
		class="relative flex min-h-dvh w-full flex-col overflow-x-hidden overscroll-none bg-[#f8f5fb] text-zinc-900 select-none dark:bg-[radial-gradient(circle_at_50%_10%,#5b1030_0%,#2d0717_46%,#130209_100%)] dark:text-white"
	>
		<!-- Ambient Glow (Dark Mode) -->
		<div
			class="pointer-events-none fixed top-12 left-1/2 hidden h-64 w-64 -translate-x-1/2 rounded-full bg-[#ff2e93]/18 blur-[75px] dark:block"
		></div>

		<!-- Sticky Top Search Header -->
		<header
			class="sticky top-0 z-30 border-b border-pink-200/70 bg-white/95 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#220512]/92"
		>
			<div class="mx-auto flex w-full max-w-[480px] items-center gap-2.5">
				<!-- Back Button -->
				<button
					type="button"
					onclick={handleBack}
					aria-label="Go back"
					class="flex h-10 w-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-pink-50 text-zinc-800 transition hover:bg-pink-100 active:scale-90 dark:border dark:border-pink-300/15 dark:bg-white/10 dark:text-white"
				>
					<ArrowLeft class="h-5 w-5 stroke-[2.3]" />
				</button>

				<!-- Pill Numeric Search Box -->
				<div
					class="relative flex h-11 min-w-0 flex-1 items-center rounded-full border border-pink-200/85 bg-pink-50/65 px-3.5 transition-all focus-within:border-[#ff2e93] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#ff2e93]/20 dark:border-pink-300/20 dark:bg-[#32091b]/85 dark:focus-within:border-[#ff2e93] dark:focus-within:bg-[#3f0c23] dark:focus-within:ring-[#ff2e93]/25"
				>
					<Search class="mr-2.5 h-4 w-4 shrink-0 text-zinc-400 dark:text-pink-200/50" />

					<input
						bind:this={inputRef}
						type="tel"
						inputmode="numeric"
						enterkeyhint="search"
						pattern="[0-9]*"
						maxlength={9}
						autocomplete="off"
						autocorrect="off"
						autocapitalize="off"
						spellcheck={false}
						data-lpignore="true"
						data-1p-ignore="true"
						placeholder="Enter 9-digit User ID"
						value={query}
						onbeforeinput={blockNonDigitsBeforeInput}
						oninput={handleQueryInput}
						onkeydown={handleKeyDown}
						disabled={isSearching}
						class="clean-search-input w-full min-w-0 font-mono text-[15px] font-bold tracking-[0.08em] text-zinc-900 placeholder:font-sans placeholder:text-xs placeholder:font-medium placeholder:tracking-normal placeholder:text-zinc-400 dark:text-white dark:placeholder:text-pink-200/40"
					/>

					{#if query.length > 0 && !isSearching}
						<button
							type="button"
							onclick={handleClearInput}
							aria-label="Clear search"
							class="ml-2 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full bg-zinc-200/85 text-zinc-600 transition hover:bg-zinc-300 active:scale-90 dark:bg-pink-200/20 dark:text-pink-100 dark:hover:bg-pink-200/30"
						>
							<X class="h-3 w-3 stroke-[2.6]" />
						</button>
					{:else if query.length === 0}
						<span class="ml-2 shrink-0 font-mono text-[10px] font-semibold text-zinc-400 dark:text-pink-200/35">
							9 DIGITS
						</span>
					{/if}
				</div>

				<!-- Right Action: Search Pill or Cancel -->
				{#if showingResultsForCurrentQuery}
					<button
						type="button"
						onclick={handleCancelSearch}
						class="shrink-0 cursor-pointer px-1.5 py-2 text-sm font-bold text-[#ff2e93] transition hover:opacity-80 active:scale-95 dark:text-[#ff5ca8]"
					>
						Cancel
					</button>
				{:else}
					<button
						type="button"
						onclick={() => executeSearch()}
						disabled={isSearching || query.length !== 9}
						class="flex h-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#d81b6f] px-4 text-xs font-bold tracking-wide text-white shadow-[0_6px_18px_rgba(255,46,147,0.36)] transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
					>
						{#if isSearching}
							<Loader2 class="h-4 w-4 animate-spin" />
						{:else}
							Search
						{/if}
					</button>
				{/if}
			</div>
		</header>

		<!-- Main Body -->
		<main
			class="relative z-10 mx-auto flex w-full max-w-[480px] flex-1 flex-col gap-5 px-4 pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]"
		>
			<!-- Inline Validation / API Error -->
			{#if errorMsg}
				<div
					role="alert"
					class="rounded-2xl border border-rose-300/70 bg-rose-50 px-4 py-2.5 text-center text-xs font-semibold text-rose-600 dark:border-rose-400/30 dark:bg-rose-950/70 dark:text-rose-200"
				>
					{errorMsg}
				</div>
			{/if}

			<!-- Search History Section -->
			{#if history.length > 0}
				<section class="space-y-2.5">
					<div class="flex items-center justify-between px-1">
						<h2
							class="text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/55"
						>
							Search History
						</h2>
						<button
							type="button"
							onclick={clearHistory}
							class="cursor-pointer text-xs font-bold text-[#ff2e93] transition hover:opacity-80 active:scale-95 dark:text-[#ff5ca8]"
						>
							Clear
						</button>
					</div>

					<div class="flex flex-wrap gap-2">
						{#each history as item (item)}
							<button
								type="button"
								onclick={() => executeSearch(item)}
								disabled={isSearching}
								class="inline-flex cursor-pointer touch-manipulation items-center gap-1.5 rounded-full border border-pink-200/80 bg-white/95 px-3 py-1.5 font-mono text-xs font-semibold text-zinc-700 shadow-2xs transition hover:border-[#ff2e93]/50 active:scale-95 dark:border-pink-300/15 dark:bg-[#2a0717]/85 dark:text-pink-100/90"
							>
								<Clock class="h-3.5 w-3.5 text-zinc-400 dark:text-pink-200/50" />
								<span>{item}</span>
							</button>
						{/each}
					</div>
				</section>
			{/if}

			<!-- Results Section -->
			{#if hasSearched}
				<section class="space-y-2.5 border-t border-pink-200/60 pt-4 dark:border-pink-300/10">
					<h3
						class="px-1 text-[11px] font-bold tracking-[0.16em] text-zinc-400 uppercase dark:text-pink-200/55"
					>
						Results
					</h3>

					{#if isSearching}
						<div
							class="flex items-center justify-center rounded-[26px] border border-pink-200/70 bg-white/95 py-10 shadow-sm dark:border-pink-300/20 dark:bg-[#230613]/90"
						>
							<Loader2 class="h-5 w-5 animate-spin text-[#ff2e93]" />
						</div>
					{:else if result}
						{@const isFemale = result.gender?.toLowerCase() === 'female'}
						{@const isMale = result.gender?.toLowerCase() === 'male'}

						<!-- Matched User Card (Tapping profile opens /u/{userId}) -->
						<div
							role="button"
							tabindex="0"
							onclick={() => result && handleOpenPublicProfile(result)}
							onkeydown={(e) => {
								if ((e.key === 'Enter' || e.key === ' ') && result) {
									e.preventDefault();
									handleOpenPublicProfile(result);
								}
							}}
							class="group flex w-full cursor-pointer touch-manipulation items-center justify-between gap-3 overflow-hidden rounded-[26px] border border-pink-200/75 bg-white/95 p-3.5 text-left shadow-[0_12px_32px_rgba(255,46,147,0.09)] backdrop-blur-xl transition hover:border-[#ff2e93]/45 active:scale-[0.99] dark:border-pink-300/20 dark:bg-[#230613]/92 dark:shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
						>
							<div class="flex min-w-0 flex-1 items-center gap-3">
								<div class="shrink-0">
									<AvatarFrame
										avatarUrl={result.avatarUrl}
										username={result.username}
										size="sm"
									/>
								</div>

								<!-- User Identity Info -->
								<div class="min-w-0 flex-1">
									<div class="flex items-center gap-1.5">
										<p
											class="truncate text-[15px] font-extrabold text-zinc-900 transition-colors group-hover:text-[#ff2e93] dark:text-white dark:group-hover:text-[#ff6bb5]"
										>
											{result.username}
										</p>

										<!-- Backend-Driven Gender Level Badge (Female = Charm, Male = Rich) -->
										<LevelPill
											kind={resultBadgeKind}
											level={result.level}
											badgeStyle={result.badgeStyle ?? null}
										/>
									</div>

									<!-- ID + Gender & Age Pill -->
									<div class="mt-1.5 flex flex-wrap items-center gap-1.5">
										<span
											class="font-mono text-xs font-bold tracking-wider text-zinc-500 dark:text-pink-200/75"
										>
											ID: {result.userId}
										</span>

										{#if isFemale}
											<span
												class="inline-flex items-center gap-0.5 rounded-full bg-pink-500/12 px-2 py-0.5 text-[10px] font-bold text-[#ff2e93] dark:bg-[#ff2e93]/20 dark:text-[#ff6bb5]"
											>
												<Venus class="h-2.5 w-2.5 stroke-[2.5]" />
												{#if result.age > 0}
													<span>{result.age}</span>
												{/if}
											</span>
										{:else if isMale}
											<span
												class="inline-flex items-center gap-0.5 rounded-full bg-sky-500/12 px-2 py-0.5 text-[10px] font-bold text-sky-600 dark:bg-sky-500/20 dark:text-sky-300"
											>
												<Mars class="h-2.5 w-2.5 stroke-[2.5]" />
												{#if result.age > 0}
													<span>{result.age}</span>
												{/if}
											</span>
										{/if}
									</div>
								</div>
							</div>

							<!-- Right Follow / Following Action -->
							<div class="flex shrink-0 items-center gap-1.5">
								{#if result.isSelf}
									<span
										class="inline-flex items-center gap-1 rounded-full border border-pink-200 bg-pink-50 px-3 py-1.5 text-xs font-bold text-[#ff2e93] dark:border-pink-300/20 dark:bg-white/10 dark:text-pink-100"
									>
										<span>You</span>
										<ChevronRight class="h-3.5 w-3.5" />
									</span>
								{:else}
									<button
										type="button"
										onclick={handleToggleFollow}
										disabled={isUpdatingFollow}
										class="inline-flex h-9 shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-all active:scale-95 disabled:opacity-60 {result.isFollowing
											? 'border border-pink-200 bg-pink-50/90 text-zinc-700 hover:bg-pink-100 dark:border-pink-300/25 dark:bg-[#360b1e]/90 dark:text-pink-100 dark:hover:bg-[#440e26]'
											: 'bg-gradient-to-r from-[#ff2e93] via-[#f42285] to-[#d81b6f] text-white shadow-[0_6px_18px_rgba(255,46,147,0.38)] hover:brightness-110'}"
									>
										{#if isUpdatingFollow}
											<Loader2 class="h-3.5 w-3.5 animate-spin" />
										{:else if result.isFollowing}
											<Check class="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
											<span>Following</span>
										{:else}
											<UserPlus class="h-3.5 w-3.5" />
											<span>Follow</span>
										{/if}
									</button>
								{/if}
							</div>
						</div>
					{:else}
						<!-- Not Found State -->
						<div
							class="flex flex-col items-center rounded-[26px] border border-pink-200/70 bg-white/95 px-6 py-9 text-center shadow-[0_12px_32px_rgba(255,46,147,0.06)] dark:border-pink-300/15 dark:bg-[#230613]/85"
						>
							<div
								class="flex h-12 w-12 items-center justify-center rounded-2xl bg-pink-500/12 text-[#ff2e93] dark:text-pink-300"
							>
								<UserX class="h-6 w-6" />
							</div>
							<p class="mt-3 text-sm font-extrabold text-zinc-900 dark:text-white">
								No user found
							</p>
							<p class="mt-1 text-xs text-zinc-500 dark:text-pink-200/55">
								Double-check the 9-digit User ID
								<span class="font-mono font-bold text-zinc-800 dark:text-pink-200/85">
									{lastSearchedQuery}
								</span>
								and try again.
							</p>
						</div>
					{/if}
				</section>
			{/if}

			<!-- Helper Tip Card -->
			<div
				class="flex items-center gap-3.5 rounded-[24px] border border-pink-200/70 bg-white/95 px-4 py-3.5 shadow-[0_10px_28px_rgba(255,46,147,0.06)] backdrop-blur-xl dark:border-pink-300/15 dark:bg-[#230613]/80"
			>
				<div
					class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-pink-200/70 bg-pink-500/12 text-[#ff2e93] dark:border-pink-400/20 dark:bg-[#ff2e93]/15 dark:text-[#ff5ca8]"
				>
					<IdCard class="h-5 w-5" />
				</div>
				<p class="text-xs leading-relaxed text-zinc-600 dark:text-pink-200/70">
					Every profile shows its 9-digit ID under the name. Tap a result card to open their public
					profile.
				</p>
			</div>
		</main>
	</div>
{/if}

<style>
	.clean-search-input {
		border: none;
		background-color: transparent;
		padding: 0;
		outline: none;
		box-shadow: none;
	}

	.clean-search-input:focus {
		border: none;
		outline: none;
		box-shadow: none;
	}
</style>
