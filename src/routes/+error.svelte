<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '@ui-sdk/svelte/button';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { errorCopy } from '#lib/ui/error-page.ts';

	const copy = $derived(errorCopy(page.status, page.error?.message));
</script>

<PageHeader title={copy.title} description={copy.text} />

<p class="status">Error {page.status}</p>
<Button data-variant="solid">
	{#snippet render({ props })}
		<a {...props} href="/">Back to recipes</a>
	{/snippet}
</Button>

<style>
	.status {
		margin-bottom: 1rem;
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}
</style>
