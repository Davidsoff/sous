<script lang="ts">
	import { Checkbox, CheckboxIndicator } from '@ui-sdk/svelte/checkbox';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import AgentText from '#lib/components/AgentText.svelte';
	import type { ShoppingItem } from '#lib/cooklang/shopping-view.ts';
	import type { BasketGroup } from '#lib/ui/shopping.ts';

	interface Props {
		supermarket: string;
		items: (BasketGroup['items'][number] & { checked: boolean })[];
		onCheckedChange: (item: ShoppingItem, checked: boolean) => void;
	}

	let { supermarket, items, onCheckedChange }: Props = $props();
	const id = $props.id();
</script>

<section aria-labelledby={id} data-print-hide>
	<h2 {id}>In basket at {supermarket}</h2>
	<ul>
		{#each items as { item, notes, hasMissing, checked } (item.key)}
			<li data-done={checked || undefined} data-partly={hasMissing || undefined}>
				{#if hasMissing}
					<!-- No checkbox: a check-off is for the whole item, and its row in the aisle has one. -->
					<AgentText>
						<span class="name">{item.name}</span>
						<span class="notes">{notes.join(' · ')}</span>
					</AgentText>
				{:else}
					<Field class="in-basket-field">
						<Checkbox
							{checked}
							onCheckedChange={(next) => {
								onCheckedChange(item, next === true);
							}}
						>
							<CheckboxIndicator />
						</Checkbox>
						<div class="text">
							<FieldLabel><span class="name">{item.name}</span></FieldLabel>
							{#if notes.length > 0}
								<FieldDescription><span class="notes">{notes.join(' · ')}</span></FieldDescription>
							{/if}
						</div>
					</Field>
				{/if}
			</li>
		{/each}
	</ul>
</section>

<style>
	section {
		padding: 1rem 1.25rem;
		border-radius: var(--sous-radius-panel);
		background: var(--sous-surface);
	}

	h2 {
		margin-bottom: 0.25rem;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		padding: 0.625rem 0;
		border-bottom: 1px solid var(--ui-border);
	}

	li:last-child {
		border-bottom: none;
	}

	li :global(.in-basket-field) {
		flex-direction: row;
		align-items: flex-start;
		gap: 0.75rem;
	}

	li :global([data-slot='checkbox']) {
		flex: none;
		margin-top: 0.125rem;
	}

	.text {
		min-width: 0;
	}

	.name,
	.notes {
		display: block;
		overflow-wrap: anywhere;
	}

	.name {
		font-size: 1.125rem;
		font-weight: 600;
		line-height: 1.35;
	}

	/* The names line up with the names of the items that have a checkbox. */
	[data-partly] {
		padding-inline-start: calc(1.25rem + 0.75rem);
	}

	.notes {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	[data-done] .name {
		color: var(--ui-muted-foreground);
		font-weight: 400;
		text-decoration: line-through;
	}
</style>
