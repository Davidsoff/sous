<script lang="ts">
	import { Checkbox, CheckboxIndicator } from '@ui-sdk/svelte/checkbox';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/svelte/menu';
	import type { ShoppingItem } from '../cooklang/shopping-view';
	import { itemNotes, neededOn } from '../ui/shopping';
	import DayLabel from './DayLabel.svelte';
	import Icon from './Icon.svelte';

	interface Props {
		item: ShoppingItem;
		today: string;
		onCheckedChange: (item: ShoppingItem, checked: boolean) => void;
		onMove: (item: ShoppingItem) => void;
		onRemove?: ((item: ShoppingItem) => void) | undefined;
	}

	let { item, today, onCheckedChange, onMove, onRemove }: Props = $props();

	const notes = $derived(itemNotes(item));
	const date = $derived(neededOn(item, today));
	const isRemovable = $derived(onRemove !== undefined && item.loose);

	function act(value: string) {
		if (value === 'remove') onRemove?.(item);
		else onMove(item);
	}
</script>

<li class="item" data-done={item.checked || undefined}>
	<Field class="field">
		<Checkbox
			checked={item.checked}
			onCheckedChange={(next) => {
				onCheckedChange(item, next === true);
			}}
		>
			<CheckboxIndicator />
		</Checkbox>
		<div class="text">
			<div class="heading">
				<FieldLabel class="name">{item.name}</FieldLabel>
				{#if date}
					<FieldDescription class="needed-on">
						<DayLabel {date} meaning="Needed on" form="month" gray={item.checked} />
					</FieldDescription>
				{/if}
			</div>
			{#if notes.length > 0}
				<FieldDescription class="notes">{notes.join(' · ')}</FieldDescription>
			{/if}
		</div>
	</Field>
	<div data-print-hide>
		<Menu onAction={act}>
			<MenuTrigger aria-label={`Actions for ${item.name}`} data-item-key={item.key} data-variant="ghost" data-size="sm">
				<Icon name="more" class="more-icon" />
			</MenuTrigger>
			<MenuContent align="end">
				<MenuItem value="move">Move to aisle…</MenuItem>
				{#if isRemovable}
					<MenuItem value="remove">Remove from list</MenuItem>
				{/if}
			</MenuContent>
		</Menu>
	</div>
</li>

<style>
	.item {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.625rem 0;
		border-bottom: 1px solid var(--ui-border);
	}

	.item :global(.more-icon) {
		width: 1.25rem;
		height: 1.25rem;
	}

	.item:last-child {
		border-bottom: none;
	}

	.item :global(.field) {
		flex: 1;
		flex-direction: row;
		align-items: flex-start;
		gap: 0.75rem;
		min-width: 0;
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

	/* The day label goes below a long name on a narrow screen. */
	.heading {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 0.125rem 0.75rem;
	}

	.item :global(.name) {
		flex: 1 1 8rem;
		min-width: 0;
		font-size: 1.125rem;
		font-weight: 600;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}

	.item :global(.needed-on) {
		flex: none;
		font-size: 1.125rem;
		line-height: 1.35;
	}

	.item :global(.notes) {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	/* Dimmed with the muted text color rather than opacity, so contrast stays at 4.5:1. */
	.item[data-done] :global(.name) {
		color: var(--ui-muted-foreground);
		font-weight: 400;
		text-decoration: line-through;
	}

	@media print {
		.item :global(.name),
		.item :global(.needed-on) {
			font-size: inherit;
		}
	}
</style>
