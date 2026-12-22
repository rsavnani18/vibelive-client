<script lang="ts">
	import { page } from '$app/state';
	import GiftWallPage from '#lib/components/profile/GiftWallPage.svelte';
</script>

<GiftWallPage userIdParam={(page.params.userId ?? '').trim()} />
