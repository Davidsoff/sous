<script lang="ts">
	import { Checkbox, CheckboxIndicator } from '@ui-sdk/svelte/checkbox';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import type { ReviewItem } from '#lib/cooklang/supermarket.ts';
	import { itemNotes } from '#lib/ui/shopping.ts';

	interface Props {
		item: ReviewItem;
		selected: boolean;
		onToggle: () => void;
	}

	let { item, selected, onToggle }: Props = $props();

	const notes = $derived(itemNotes(item));
</script>

<li class="item">
	<Field class="field">
		<Checkbox checked={selected} onCheckedChange={onToggle}>
			<CheckboxIndicator />
		</Checkbox>
		<div class="text">
			<FieldLabel class="name">{item.name}</FieldLabel>
			{#if notes.length > 0}
				<FieldDescription class="notes">{notes.join(' · ')}</FieldDescription>
			{/if}
		</div>
	</Field>
</li>

<style>
	.item {
		padding: 0.625rem 0;
		border-bottom: 1px solid var(--ui-border);
	}

	.item:last-child {
		border-bottom: none;
	}

	.item :global(.field) {
		flex-direction: row;
		align-items: flex-start;
		gap: 0.75rem;
	}

	.item :global([data-slot='checkbox']) {
		flex: none;
		margin-top: 0.125rem;
	}

	.text {
		display: grid;
		flex: 1;
		gap: 0.125rem;
		min-width: 0;
	}

	.item :global(.name) {
		font-size: 1.125rem;
		font-weight: 600;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}

	.item :global(.notes) {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}
</style>
