<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import PageHeader from '../../lib/components/PageHeader.svelte';
</script>

<PageHeader title="Pantry" description="What you have at home">
	{#snippet actions()}
		<Button>
			{#snippet render({ props })}
				<a {...props} href="/new">Add</a>
			{/snippet}
		</Button>
	{/snippet}
</PageHeader>
