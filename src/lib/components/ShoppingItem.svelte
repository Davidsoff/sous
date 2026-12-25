<script lang="ts">
	import { Checkbox, CheckboxIndicator } from '@ui-sdk/svelte/checkbox';
	import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/svelte/collapsible';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/svelte/menu';
	import type { ShoppingItem } from '../cooklang/shopping-view';
	import { itemNotes, neededOn, otherDays, useNotes } from '../ui/shopping';
	import AgentText from './AgentText.svelte';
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
	const others = $derived(otherDays(item));
	const id = $props.id();
	const isRemovable = $derived(onRemove !== undefined && item.loose);

	function act(value: string) {
		if (value === 'remove') onRemove?.(item);
		else onMove(item);
	}
</script>

{#snippet summary()}
	<div class="heading">
		<FieldLabel class="name"><span id={`${id}-name`}>{item.name}</span></FieldLabel>
		{#if date}
			<FieldDescription class="needed-on">
				{#if others > 0}
					<CollapsibleTrigger class="days-trigger" id={`${id}-days`} aria-labelledby={`${id}-days ${id}-name`}>
						<DayLabel {date} meaning="Needed on" form="month" gray={item.checked} />
						<span class="others">+{others} {others === 1 ? 'day' : 'days'}</span>
						<Icon name="chevron-right" class="days-icon" />
					</CollapsibleTrigger>
				{:else}
					<DayLabel {date} meaning="Needed on" form="month" gray={item.checked} />
				{/if}
			</FieldDescription>
		{/if}
	</div>
	{#if notes.length > 0}
		<FieldDescription class="notes">{notes.join(' · ')}</FieldDescription>
	{/if}
{/snippet}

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
		{#if date && others > 0}
			<Collapsible class="text">
				<!-- eslint-disable-next-line sonarjs/no-use-of-empty-return-value -- a snippet has no result, and @render only shows it -->
				{@render summary()}
				<!-- The closed list stays in the page, because the printed list shows it. -->
				<CollapsiblePanel keepMounted>
					<ul class="days-list" aria-label={`Days for ${item.name}`}>
						{#each item.uses as use (use.date)}
							{@const amounts = useNotes(use).join(' · ')}
							<li class="use">
								<AgentText>
									{#if use.date}
										<DayLabel date={use.date} meaning="" form="month" gray={item.checked || use.date < today} />
									{:else}
										<span class="visually-hidden">No date</span>
									{/if}
									{#if amounts}<span class="amounts">{amounts}</span>{/if}
								</AgentText>
								<span class="sources">
									{#each use.sources as source (source)}
										<AgentText>{source}</AgentText>
									{/each}
									{#if use.loose}
										<AgentText>Added by hand</AgentText>
									{/if}
								</span>
							</li>
						{/each}
					</ul>
				</CollapsiblePanel>
			</Collapsible>
		{:else}
			<div class="text">
				<!-- eslint-disable-next-line sonarjs/no-use-of-empty-return-value -- a snippet has no result, and @render only shows it -->
				{@render summary()}
			</div>
		{/if}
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

	.item :global(.text) {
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

	.item :global(.days-trigger) {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		position: relative;
		min-height: 0;
		font: inherit;
	}

	.others {
		font-size: 1rem;
		font-weight: 600;
	}

	/* The target grows into the padding of the item and over the notes, so the rows keep their height. */
	@media (pointer: coarse) {
		.item :global(.days-trigger)::after {
			position: absolute;
			inset: calc((100% - 2.75rem) / 2) 0;
			content: '';
		}

		.heading:has(:global(.days-trigger)) {
			row-gap: 0.625rem;
		}
	}

	.item :global(.days-icon) {
		width: 1.125rem;
		height: 1.125rem;
		transition: rotate 150ms;
	}

	.item :global(.days-trigger[data-open] .days-icon) {
		rotate: 90deg;
	}

	.item :global([data-slot='collapsible-panel']) {
		container: days / inline-size;
	}

	/* The columns are the day, the amounts and the recipes. In a narrow list, the recipes go below the amounts. */
	.days-list {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: 0.5rem 0.75rem;
		margin: 0.5rem 0 0.25rem;
		padding: 0;
		list-style: none;
	}

	.use,
	.use > :global([data-slot='text-label']) {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: baseline;
	}

	.use {
		row-gap: 0.125rem;
		overflow-wrap: anywhere;
	}

	.use :global(.day-label) {
		justify-self: start;
	}

	.amounts,
	.sources {
		grid-column: 2;
	}

	.amounts {
		color: var(--ui-foreground);
	}

	.sources {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	.sources > :global(:not(:last-child))::after {
		content: ', ';
	}

	@container days (width >= 26rem) {
		.days-list {
			grid-template-columns: max-content fit-content(45%) minmax(0, 1fr);
		}

		.use > :global([data-slot='text-label']) {
			grid-column: span 2;
		}

		.sources {
			grid-column: 3;
		}
	}

	.use:not(:has(.amounts)) .sources {
		grid-row: 1;
	}

	/* Dimmed with the muted text color rather than opacity, so contrast stays at 4.5:1. */
	.item[data-done] :global(.name),
	.item[data-done] .others,
	.item[data-done] .amounts {
		color: var(--ui-muted-foreground);
	}

	.item[data-done] :global(.name) {
		font-weight: 400;
		text-decoration: line-through;
	}

	@media print {
		.item :global(.name),
		.item :global(.needed-on) {
			font-size: inherit;
		}

		.item :global(.days-icon) {
			display: none;
		}
	}

	/* ui-sdk hides a closed panel with an important rule in its layer, so only a rule in that layer can show it. */
	@layer ui-sdk {
		@media print {
			.item :global([data-slot='collapsible-panel'][hidden]) {
				display: block !important;
			}
		}
	}
</style>
