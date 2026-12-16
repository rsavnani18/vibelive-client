<script lang="ts">
	import { onMount } from 'svelte';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { auth } from '#lib/firebase';
	import { isNativeApp } from '#lib/auth';
	import { onAuthStateChanged, type User } from 'firebase/auth';
	import { Geolocation } from '@capacitor/geolocation';

	let isSyncing = false;

	async function getCoordinatesSilently(): Promise<{ lat: number; lng: number } | null> {
		try {
			if (isNativeApp()) {
				let perm = await Geolocation.checkPermissions();

				const isGranted =
					perm.location === 'granted' || perm.coarseLocation === 'granted';

				if (!isGranted) {
					perm = await Geolocation.requestPermissions();
				}

				if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
					return null;
				}

				const pos = await Geolocation.getCurrentPosition({
					enableHighAccuracy: false,
					timeout: 10000,
					maximumAge: 60000
				});

				return {
					lat: pos.coords.latitude,
					lng: pos.coords.longitude
				};
			}

			if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
				const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
					navigator.geolocation.getCurrentPosition(resolve, reject, {
						enableHighAccuracy: false,
						timeout: 10000,
						maximumAge: 60000
					});
				});

				return {
					lat: pos.coords.latitude,
					lng: pos.coords.longitude
				};
			}
		} catch {
			// User denied permission or GPS unavailable -> stay completely silent
		}

		return null;
	}

	async function syncLocation(firebaseUser: User) {
		if (isSyncing) return;
		isSyncing = true;

		try {
			const coords = await getCoordinatesSilently();
			if (!coords) return;

			if (
				!Number.isFinite(coords.lat) ||
				!Number.isFinite(coords.lng) ||
				(coords.lat === 0 && coords.lng === 0)
			) {
				return;
			}

			const idToken = await firebaseUser.getIdToken();
			await fetch(`${PUBLIC_API_BASE_URL}/user/update-user-location`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${idToken}`
				},
				body: JSON.stringify({
					lat: coords.lat,
					lng: coords.lng
				})
			});
		} catch {
			// Strictly non-blocking & error-free background task
		} finally {
			isSyncing = false;
		}
	}

	onMount(() => {
		if (auth.currentUser) {
			void syncLocation(auth.currentUser);
			return;
		}

		const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
			unsubscribe();
			if (firebaseUser) {
				void syncLocation(firebaseUser);
			}
		});

		return () => unsubscribe();
	});
</script>
