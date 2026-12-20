<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import EmptyState from '../../lib/components/EmptyState.svelte';
</script>

<EmptyState title="Nothing planned" description="Add a recipe to a day to start." icon="plan">
	<Button>
		{#snippet render({ props })}
			<a {...props} href="/import">Import a recipe</a>
		{/snippet}
	</Button>
</EmptyState>
