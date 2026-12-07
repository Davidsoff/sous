<script lang="ts">
	import Icon from './Icon.svelte';
	import { watchOnline } from '../ui/offline';

	let online = $state(true);

	$effect(() => watchOnline({ navigator, window: globalThis }, (next) => (online = next)));
</script>

<div class="offline" role="status" data-print-hide>
	{#if !online}
		<p>
			<Icon name="offline" />
			<span>You’re offline. Recipes you opened recently still work; changes can’t be saved until you reconnect.</span>
		</p>
	{/if}
</div>

<style>
	p {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0 0 1rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
		background: var(--ui-muted);
		color: var(--sous-warning);
		font-size: 0.875rem;
		font-weight: 500;
	}

	p :global(svg) {
		flex: none;
		width: 1.25rem;
		height: 1.25rem;
	}
</style>
