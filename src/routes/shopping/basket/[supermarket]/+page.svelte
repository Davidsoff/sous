<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { SvelteSet } from 'svelte/reactivity';
	import AgentText from '#lib/components/AgentText.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { fillProblem } from '#lib/ui/basket.ts';
	import { createOnline } from '#lib/ui/online.svelte.ts';
	import type { PageProps } from './$types';
	import ReviewItem from './ReviewItem.svelte';

	let { data }: PageProps = $props();

	const { items, supermarket } = $derived(data.review);
	const deselected = new SvelteSet<string>();
	const online = createOnline();
	const id = $props.id();

	const selectedCount = $derived(items.filter((item) => !deselected.has(item.key)).length);
	const description = $derived(items.length > 0 ? `${String(selectedCount)} of ${String(items.length)} items selected` : undefined);
	const problem = $derived(fillProblem(online.current) ?? 'No product is chosen yet.');

	function toggle(key: string) {
		if (!deselected.delete(key)) deselected.add(key);
	}
</script>

<PageHeader title={`Fill basket at ${supermarket.name}`} {description} />

{#if items.length === 0}
	<EmptyState
		icon="shopping"
		title="Nothing is left to buy"
		description="Each item on the shopping list is checked off or already at home."
	>
		<Button>
			{#snippet render({ props })}<a {...props} href="/shopping">Open the shopping list</a>{/snippet}
		</Button>
	</EmptyState>
{:else}
	<ul aria-label="Items left to buy">
		{#each items as item (item.key)}
			<ReviewItem
				{item}
				selected={!deselected.has(item.key)}
				onToggle={() => {
					toggle(item.key);
				}}
			/>
		{/each}
	</ul>
	<div class="fill">
		<Button data-variant="solid" disabled focusableWhenDisabled aria-describedby={`${id}-problem`}>Fill basket</Button>
		<p id={`${id}-problem`} class="problem"><AgentText>{problem}</AgentText></p>
	</div>
{/if}

<style>
	ul {
		max-width: 48rem;
		margin: 0;
		padding: 1rem 1.25rem;
		border-radius: var(--sous-radius-panel);
		background: var(--sous-surface);
		list-style: none;
	}

	.fill {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		margin-top: 1rem;
	}

	.problem {
		margin: 0;
		color: var(--ui-muted-foreground);
	}
</style>
