<script lang="ts">
	import { Checkbox, CheckboxIndicator } from '@ui-sdk/svelte/checkbox';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/svelte/menu';
	import { ADDED_BY_HAND, type ShoppingRow } from '../cooklang/shopping-list';
	import { rowNotes } from '../ui/shopping';

	interface Props {
		row: ShoppingRow;
		onCheckedChange: (row: ShoppingRow, checked: boolean) => void;
		onMove: (row: ShoppingRow) => void;
		onRemove?: (row: ShoppingRow) => void;
	}

	let { row, onCheckedChange, onMove, onRemove }: Props = $props();

	const notes = $derived(rowNotes(row));
	const removable = $derived(onRemove !== undefined && row.sources.includes(ADDED_BY_HAND));

	function act(value: string) {
		if (value === 'remove') onRemove?.(row);
		else onMove(row);
	}
</script>

<li class="item" data-done={row.checked || undefined}>
	<Field class="field">
		<Checkbox checked={row.checked} onCheckedChange={(next) => onCheckedChange(row, next === true)}>
			<CheckboxIndicator />
		</Checkbox>
		<div class="text">
			<FieldLabel class="name">{row.name}</FieldLabel>
			{#if notes.length}
				<FieldDescription class="notes">{notes.join(' · ')}</FieldDescription>
			{/if}
		</div>
	</Field>
	<div data-print-hide>
		<Menu onAction={act}>
			<MenuTrigger aria-label={`Actions for ${row.name}`} data-variant="ghost" data-size="sm">
				<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false">
					<circle cx="5" cy="12" r="1.75" />
					<circle cx="12" cy="12" r="1.75" />
					<circle cx="19" cy="12" r="1.75" />
				</svg>
			</MenuTrigger>
			<MenuContent align="end">
				<MenuItem value="move">Move to aisle…</MenuItem>
				{#if removable}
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
		gap: 0.125rem;
		min-width: 0;
	}

	.item :global(.name) {
		font-weight: 500;
		overflow-wrap: anywhere;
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
</style>
