<script lang="ts">
	import { page } from '$app/state';
	import StarFansPage from '#lib/components/profile/StarFansPage.svelte';
</script>

<StarFansPage userIdParam={(page.params.userId ?? '').trim()} />
