<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/svelte/collapsible';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { Switch, SwitchThumb } from '@ui-sdk/svelte/switch';
	import { toast } from '@ui-sdk/svelte/toast';
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import { createConfirmDialog } from '#lib/components/confirm-dialog.svelte.ts';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MoveToAisleDialog from '#lib/components/MoveToAisleDialog.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import ServingsInput from '#lib/components/ServingsInput.svelte';
	import ShoppingItem from '#lib/components/ShoppingItem.svelte';
	import { quantityText } from '#lib/cooklang/quantity.ts';
	import type { ListEntry, ShoppingItem as ShoppingItemData, ShoppingView } from '#lib/cooklang/shopping-view.ts';
	import { api, recipeUrl } from '#lib/ui/api.ts';
	import { refresh, refreshSync } from '#lib/ui/kit.ts';
	import { mutate } from '#lib/ui/mutate.ts';
	import { weekTitle } from '#lib/cooklang/calendar.ts';
	import { planUrl, servingsQuantity } from '#lib/ui/plan.ts';
	import {
		aisleOf,
		aisleOptions,
		arrangeGroups,
		countRows,
		isChecked,
		listServings,
		menuHint,
		menuWeek,
		splitItems,
		startAutoRefresh
	} from '#lib/ui/shopping.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const AT_HOME = 'Already at home';

	// The view from a POST stays until the next full refresh: refreshSync() keeps data.view.
	const serverView = $derived(data.view);
	let view = $derived(serverView);
	const overrides = new SvelteMap<string, boolean>();
	let saving = 0;
	let latest = 0;
	let isHideChecked = $state(false);
	let extraItems = $state('');
	let moving = $state<ShoppingItemData | null>(null);
	let isMoveOpen = $state(false);
	const ask = createConfirmDialog();

	const groups = $derived(arrangeGroups(view.aisles, overrides, isHideChecked));
	const atHomeGroup = $derived({ name: AT_HOME, items: view.atHome });
	const atHome = $derived(arrangeGroups([atHomeGroup], overrides, isHideChecked).at(0)?.items ?? []);
	// "Already at home" is not to buy, but Remove checked still counts it.
	const counts = $derived(countRows(view.aisles, overrides));
	const checkedCount = $derived(counts.checked + countRows([atHomeGroup], overrides).checked);
	// Remove checked takes only loose items. Checked recipe ingredients stay.
	const checkedLooseCount = $derived(
		[...view.aisles.flatMap((group) => group.items), ...view.atHome].filter((row) => row.loose && isChecked(row, overrides)).length
	);
	const doneText = $derived.by(() => {
		if (counts.total > 0) return 'Everything is checked off.';
		return view.atHome.length > 0 ? 'The pantry covers the whole list.' : 'Nothing to buy yet.';
	});
	const listed = $derived(view.entries.filter((entry) => entry.kind !== 'item'));
	const isEmpty = $derived(view.entries.length === 0);
	const description = $derived(isEmpty ? undefined : `${String(counts.total - counts.checked)} of ${String(counts.total)} left to buy`);

	onMount(() => {
		return startAutoRefresh({
			refresh,
			busy: () => saving > 0 || overrides.size > 0,
			onError: (error) => {
				console.warn('Could not refresh the shopping list', error);
			}
		});
	});

	async function didSend(body: Record<string, unknown>, failure: string, success?: string): Promise<boolean> {
		const isAlone = saving === 0;
		const id = ++latest;
		saving++;
		try {
			return await mutate(() => api<ShoppingView>('/api/shopping', { json: body }), {
				failure,
				success,
				after: (result) => {
					// Two sends can finish out of order, so a send that overlapped another can return an older list.
					if (!isAlone || id !== latest || saving > 1) return refresh();
					view = result;
					return refreshSync();
				}
			});
		} finally {
			saving--;
		}
	}

	async function check(row: ShoppingItemData, checked: boolean) {
		overrides.set(row.key, checked);
		// Unchecking sends every synonym, since another client may have checked it under one.
		const isSent = await didSend(
			{ action: 'check', names: checked ? [row.name] : row.names, checked },
			`Couldn’t ${checked ? 'check off' : 'uncheck'} ${row.name}`
		);
		if (overrides.get(row.key) === checked) overrides.delete(row.key);
		if (!isSent) await refresh();
	}

	async function addItems(event: SubmitEvent) {
		event.preventDefault();
		const items = splitItems(extraItems);
		if (items.length === 0) return;
		if (await didSend({ action: 'add-items', items }, 'Couldn’t add the items')) extraItems = '';
	}

	async function setServings(entry: ListEntry, servings: number | null) {
		if (servings === null || servings <= 0 || servings === listServings(entry.quantity, data.servings[entry.path ?? ''] ?? null)) return;
		await didSend(
			{ action: 'update', index: entry.index, quantity: servingsQuantity(servings) },
			`Couldn’t change the servings of ${entry.label}`
		);
	}

	async function clearList() {
		const isYes = await ask({
			title: 'Clear the shopping list?',
			description: 'This removes every recipe, menu and item from the list, and all check-offs.',
			confirmLabel: 'Clear everything',
			agentConfirm: 'Removes every recipe and item from the shopping list'
		});
		if (isYes) await didSend({ action: 'clear' }, 'Couldn’t clear the list');
	}

	async function removeChecked() {
		const noun = checkedLooseCount === 1 ? 'item' : 'items';
		const removes =
			checkedLooseCount === 0
				? 'No checked item was added by hand.'
				: `This removes ${String(checkedLooseCount)} checked ${noun} that you added by hand.`;
		const isYes = await ask({
			title: 'Remove the checked items you added by hand?',
			description: `${removes} Checked ingredients of recipes and week menus stay on the list.`,
			confirmLabel: 'Remove checked items',
			agentConfirm: 'Removes the checked items added by hand from the shopping list. Checked recipe and week menu ingredients stay.'
		});
		if (isYes) await didSend({ action: 'remove-checked' }, 'Couldn’t remove the checked items');
	}

	async function removeEntry(entry: ListEntry) {
		const isYes = await ask({
			title: `Remove ${entry.label} from the list?`,
			description: 'Its ingredients leave the shopping list too.',
			confirmLabel: 'Remove from list',
			agentConfirm: `Removes ${entry.label} and its ingredients from the shopping list`
		});
		if (isYes) await didSend({ action: 'remove', index: entry.index }, `Couldn’t remove ${entry.label} from the list`);
	}

	// A shopping item that a recipe also needs keeps the recipe part, so the texts say what goes.
	async function removeItem(row: ShoppingItemData) {
		const recipes = row.sources.join(', ');
		const isPartly = recipes !== '';
		const isYes = await ask(
			isPartly
				? {
						title: `Remove the ${row.name} you added by hand?`,
						description: `The amount for ${recipes} stays on the list.`,
						confirmLabel: 'Remove item',
						agentConfirm: `Removes the ${row.name} added by hand from the shopping list. The amount for ${recipes} stays.`
					}
				: {
						title: `Remove ${row.name} from the list?`,
						confirmLabel: 'Remove item',
						agentConfirm: `Removes ${row.name} from the shopping list`
					}
		);
		if (!isYes) return;
		await didSend(
			{ action: 'remove-items', names: row.names },
			`Couldn’t remove ${row.name} from the list`,
			isPartly ? `Removed the ${row.name} you added by hand` : `Removed ${row.name} from the list`
		);
	}

	function startMove(row: ShoppingItemData) {
		moving = row;
		isMoveOpen = true;
	}

	async function moveTo(aisle: string) {
		const name = moving?.name;
		if (!name) return;
		latest++;
		saving++;
		// No toast on failure: MoveToAisleDialog shows the error.
		try {
			await api('/api/pantry', { json: { action: 'set-aisle', ingredient: name, aisle } });
		} finally {
			saving--;
		}
		toast.success(`Moved ${name} to ${aisle}`);
		await refresh();
	}
</script>

<PageHeader title="Shopping list" {description}>
	{#snippet actions()}
		{#if !isEmpty}
			<Button disabled={checkedCount === 0} onclick={() => void removeChecked()}>Remove checked</Button>
			<Button onclick={() => void clearList()}>Clear list</Button>
		{/if}
	{/snippet}
</PageHeader>

<form class="add" onsubmit={addItems} data-print-hide>
	<Field class="add-field">
		<FieldLabel>Add items</FieldLabel>
		<Input bind:value={extraItems} placeholder="2 kg potatoes, 1 l milk" autocomplete="off" />
		<FieldDescription>Separate several items with commas. Press Enter to add.</FieldDescription>
	</Field>
	<Button type="submit" data-variant="solid">Add to list</Button>
</form>

{#if view.missing.length > 0 || view.warnings.length > 0}
	<section class="notice" aria-label="Problems with this list">
		<ul>
			{#each view.missing as path (path)}
				<li>Can’t find the recipe {path}. Remove it from the list, or restore the recipe.</li>
			{/each}
			{#each view.warnings as warning (warning)}
				<li>{warning}</li>
			{/each}
		</ul>
	</section>
{/if}

{#if isEmpty}
	<EmptyState
		icon="shopping"
		title="Your shopping list is empty"
		description="Add a recipe from its page, add this week’s plan, or type items above."
	>
		<Button>
			{#snippet render({ props })}<a {...props} href="/">Browse recipes</a>{/snippet}
		</Button>
		<Button>
			{#snippet render({ props })}<a {...props} href="/plan">Open the planner</a>{/snippet}
		</Button>
	</EmptyState>
{:else}
	<div class="layout">
		<div class="groups">
			<div class="bar" data-print-hide>
				<Field class="switch-field">
					<Switch bind:checked={isHideChecked}>
						<SwitchThumb />
					</Switch>
					<FieldLabel>Hide checked</FieldLabel>
				</Field>
			</div>
			{#each groups as group, index (group.name)}
				<section class="group" aria-labelledby={`aisle-${String(index)}`}>
					<h2 id={`aisle-${String(index)}`}>{group.name}</h2>
					<ul>
						{#each group.items as row (row.key)}
							<ShoppingItem {row} onCheckedChange={check} onMove={startMove} onRemove={removeItem} />
						{/each}
					</ul>
				</section>
			{:else}
				<p class="all-done">{doneText}</p>
			{/each}
			{#if atHome.length > 0}
				<section class="group at-home" aria-label={AT_HOME} data-print-hide>
					<Collapsible>
						<h2 class="at-home-heading">
							<CollapsibleTrigger class="at-home-trigger">
								{AT_HOME}
								<Icon name="chevron-right" class="at-home-icon" />
							</CollapsibleTrigger>
							<span class="hint">{atHome.length} {atHome.length === 1 ? 'item' : 'items'}</span>
						</h2>
						<CollapsiblePanel>
							<ul>
								{#each atHome as row (row.key)}
									<ShoppingItem {row} onCheckedChange={check} onMove={startMove} onRemove={removeItem} />
								{/each}
							</ul>
						</CollapsiblePanel>
					</Collapsible>
				</section>
			{/if}
		</div>

		{#if listed.length > 0}
			<section class="listed" aria-labelledby="on-this-list">
				<h2 id="on-this-list">On this list</h2>
				<ul>
					{#each listed as entry (entry.index)}
						{const servings = $derived(listServings(entry.quantity, data.servings[entry.path ?? ''] ?? null))}
						{const week = $derived(entry.kind === 'menu' && entry.path ? menuWeek(entry.path) : null)}
						<li class="entry">
							<div class="entry-text">
								{#if entry.kind === 'recipe' && entry.found && entry.path}
									<a href={recipeUrl(entry.path)}>{entry.label}</a>
								{:else}
									<span>{entry.label}</span>
								{/if}
								{#if !entry.found}
									<span class="warning">Not found</span>
								{:else if entry.kind === 'menu'}
									<span class="hint">{menuHint(entry.quantity)}</span>
								{:else if servings === null}
									<span class="hint">{quantityText(entry.quantity)}</span>
								{/if}
							</div>
							<div class="entry-actions" data-print-hide>
								{#if entry.kind === 'recipe' && entry.found}
									<ServingsInput
										value={servings}
										label={`Servings for ${entry.label}`}
										class="servings"
										onCommit={(next: number | null) => setServings(entry, next)}
									/>
								{:else if week}
									<Button data-size="sm">
										{#snippet render({ props })}
											<a {...props} href={planUrl(week)}>Open <span class="visually-hidden">{weekTitle(week)}</span> in planner</a>
										{/snippet}
									</Button>
								{/if}
								<Button data-size="sm" onclick={() => void removeEntry(entry)}>
									Remove <span class="visually-hidden">{entry.label}</span>
								</Button>
							</div>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>
{/if}

<MoveToAisleDialog
	bind:open={isMoveOpen}
	item={moving?.name ?? ''}
	current={moving ? aisleOf(view.aisles, moving.key) : null}
	aisles={aisleOptions(data.aisles, view.aisles)}
	onMove={moveTo}
/>

<ConfirmDialog {ask} />

<style>
	.add {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 0.5rem 0.75rem;
		margin-bottom: 1.5rem;
	}

	.add :global(.add-field) {
		flex: 1 1 18rem;
	}

	.add > :global([data-slot='button']) {
		margin-top: 1.75rem;
	}

	.notice {
		margin-bottom: 1.5rem;
		padding: 0.75rem 1rem;
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
		background: var(--sous-surface);
		color: var(--sous-warning);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.notice ul {
		margin: 0;
		padding-inline-start: 1.25rem;
	}

	.layout {
		display: grid;
		gap: 2rem;
		align-items: start;
	}

	@media (width >= 56rem) {
		.layout {
			grid-template-columns: minmax(0, 1fr) 20rem;
		}
	}

	.bar {
		display: flex;
		justify-content: flex-end;
		margin-bottom: 0.5rem;
	}

	.bar :global(.switch-field) {
		gap: 0.5rem;
	}

	.groups {
		display: grid;
		gap: 1.5rem;
	}

	.group,
	.listed {
		padding: 0.75rem 1rem;
		border: 1px solid var(--ui-border);
		border-radius: calc(var(--ui-radius) * 2);
		background: var(--sous-surface);
	}

	.group h2,
	.listed h2 {
		font-size: 1.125rem;
		margin-bottom: 0.25rem;
	}

	.at-home-heading {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.at-home :global(.at-home-trigger) {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font: inherit;
	}

	.at-home :global(.at-home-icon) {
		width: 1.125rem;
		height: 1.125rem;
		transition: rotate 150ms;
	}

	.at-home :global(.at-home-trigger[data-open] .at-home-icon) {
		rotate: 90deg;
	}

	.all-done {
		color: var(--ui-muted-foreground);
	}

	.entry {
		display: grid;
		gap: 0.5rem;
		padding: 0.625rem 0;
		border-bottom: 1px solid var(--ui-border);
	}

	.entry:last-child {
		border-bottom: none;
	}

	.entry-text {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.25rem 0.5rem;
		overflow-wrap: anywhere;
	}

	.hint {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	.warning {
		color: var(--sous-warning);
		font-size: 0.875rem;
	}

	.entry-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.entry-actions :global(.servings) {
		max-width: 9rem;
	}
</style>
