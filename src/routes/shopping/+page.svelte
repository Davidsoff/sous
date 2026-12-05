<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from '@ui-sdk/svelte/number-input';
	import { Switch, SwitchThumb } from '@ui-sdk/svelte/switch';
	import { toast } from '@ui-sdk/svelte/toast';
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import ConfirmDialog, { createConfirmDialog } from '#lib/components/ConfirmDialog.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import MoveToAisleDialog from '#lib/components/MoveToAisleDialog.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import ShoppingItem from '#lib/components/ShoppingItem.svelte';
	import type { ShoppingRow } from '#lib/cooklang/shopping-list.ts';
	import { quantityText } from '#lib/cooklang/quantity.ts';
	import type { ListEntry, ShoppingView } from '#lib/server/services/shopping.ts';
	import { api, errorMessage, recipeUrl } from '#lib/ui/api.ts';
	import { refresh } from '#lib/ui/kit.ts';
	import { planUrl, weekTitle } from '#lib/ui/plan.ts';
	import { aisleOf, aisleOptions, arrangeGroups, countRows, entryServings, menuHint, menuWeek, servingsQuantity, splitItems, startAutoRefresh } from '#lib/ui/shopping.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let view = $derived(data.view);
	const overrides = new SvelteMap<string, boolean>();
	let saving = 0;
	let hideChecked = $state(false);
	let newItems = $state('');
	let moving = $state<ShoppingRow | null>(null);
	let moveOpen = $state(false);
	const ask = createConfirmDialog();

	const groups = $derived(arrangeGroups(view.groups, overrides, hideChecked));
	const counts = $derived(countRows(view.groups, overrides));
	const listed = $derived(view.entries.filter((entry) => entry.kind !== 'item'));
	const empty = $derived(view.entries.length === 0);
	const description = $derived(empty ? undefined : `${counts.total - counts.checked} of ${counts.total} left to buy`);

	onMount(() =>
		startAutoRefresh({
			refresh,
			busy: () => saving > 0 || overrides.size > 0,
			onError: (error) => console.warn('Could not refresh the shopping list', error)
		})
	);

	async function send(body: Record<string, unknown>): Promise<boolean> {
		saving++;
		try {
			view = await api<ShoppingView>('/api/shopping', { json: body });
			return true;
		} catch (error) {
			toast.error(errorMessage(error));
			return false;
		} finally {
			saving--;
		}
	}

	async function change(body: Record<string, unknown>): Promise<boolean> {
		const ok = await send(body);
		if (ok) await refresh();
		return ok;
	}

	async function check(row: ShoppingRow, checked: boolean) {
		overrides.set(row.key, checked);
		// Unchecking sends every synonym, since another client may have checked it under one.
		await send({ action: 'check', names: checked ? [row.name] : row.names, checked });
		if (overrides.get(row.key) === checked) overrides.delete(row.key);
		await refresh();
	}

	async function addItems(event: SubmitEvent) {
		event.preventDefault();
		const items = splitItems(newItems);
		if (!items.length) return;
		if (await change({ action: 'add-items', items })) newItems = '';
	}

	async function setServings(entry: ListEntry, servings: number | null) {
		if (servings === null || servings <= 0) return;
		if (servings === entryServings(entry.quantity, data.servings[entry.path ?? ''] ?? null)) return;
		await change({ action: 'update', index: entry.index, quantity: servingsQuantity(servings) });
	}

	async function clearList() {
		const yes = await ask({
			title: 'Clear the shopping list?',
			description: 'This removes every recipe, menu and item from the list, and all check-offs.',
			confirmLabel: 'Clear everything',
			agentConfirm: 'Removes every recipe and item from the shopping list'
		});
		if (yes) await change({ action: 'clear' });
	}

	async function removeChecked() {
		const yes = await ask({
			title: 'Remove the checked items?',
			description: `This removes ${counts.checked} checked ${counts.checked === 1 ? 'item' : 'items'} from the list.`,
			confirmLabel: 'Remove checked items',
			agentConfirm: 'Removes every checked item from the shopping list'
		});
		if (yes) await change({ action: 'remove-checked' });
	}

	async function removeEntry(entry: ListEntry) {
		const yes = await ask({
			title: `Remove ${entry.label} from the list?`,
			description: 'Its ingredients leave the shopping list too.',
			confirmLabel: 'Remove from list',
			agentConfirm: `Removes ${entry.label} and its ingredients from the shopping list`
		});
		if (yes) await change({ action: 'remove', index: entry.index });
	}

	async function removeItem(row: ShoppingRow) {
		const yes = await ask({
			title: `Remove ${row.name} from the list?`,
			confirmLabel: 'Remove item',
			agentConfirm: `Removes ${row.name} from the shopping list`
		});
		if (!yes) return;
		if (await change({ action: 'remove-items', names: row.names })) toast.success(`Removed ${row.name} from the list`);
	}

	function startMove(row: ShoppingRow) {
		moving = row;
		moveOpen = true;
	}

	async function moveTo(aisle: string) {
		const name = moving?.name;
		if (!name) return;
		saving++;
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
		{#if !empty}
			<Button disabled={counts.checked === 0} onclick={() => void removeChecked()}>Remove checked</Button>
			<Button onclick={() => void clearList()}>Clear list</Button>
		{/if}
	{/snippet}
</PageHeader>

<form class="add" onsubmit={addItems} data-print-hide>
	<Field class="add-field">
		<FieldLabel>Add items</FieldLabel>
		<Input bind:value={newItems} placeholder="2 kg potatoes, 1 l milk" autocomplete="off" />
		<FieldDescription>Separate several items with commas. Press Enter to add.</FieldDescription>
	</Field>
	<Button type="submit" data-variant="solid">Add to list</Button>
</form>

{#if view.missing.length || view.warnings.length}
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

{#if empty}
	<EmptyState icon="shopping" title="Your shopping list is empty" description="Add a recipe from its page, add this week’s plan, or type items above.">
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
					<Switch bind:checked={hideChecked}>
						<SwitchThumb />
					</Switch>
					<FieldLabel>Hide checked</FieldLabel>
				</Field>
			</div>
			{#each groups as group, i (group.name)}
				<section class="group" aria-labelledby={`aisle-${i}`}>
					<h2 id={`aisle-${i}`}>{group.name}</h2>
					<ul>
						{#each group.rows as row (row.key)}
							<ShoppingItem {row} onCheckedChange={check} onMove={startMove} onRemove={removeItem} />
						{/each}
					</ul>
				</section>
			{:else}
				<p class="all-done">{counts.total ? 'Everything is checked off.' : 'Nothing to buy yet.'}</p>
			{/each}
		</div>

		{#if listed.length}
			<section class="listed" aria-labelledby="on-this-list">
				<h2 id="on-this-list">On this list</h2>
				<ul>
					{#each listed as entry (entry.index)}
						{const servings = $derived(entryServings(entry.quantity, data.servings[entry.path ?? ''] ?? null))}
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
									<NumberInput value={servings} min={1} max={100} onValueCommit={(next) => setServings(entry, next)}>
										<NumberInputGroup class="servings">
											<NumberInputDecrement aria-label="Fewer servings" />
											<NumberInputControl aria-label={`Servings for ${entry.label}`} />
											<NumberInputIncrement aria-label="More servings" />
										</NumberInputGroup>
									</NumberInput>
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
	bind:open={moveOpen}
	item={moving?.name ?? ''}
	current={moving ? aisleOf(view.groups, moving.key) : null}
	aisles={aisleOptions(data.aisles, view.groups)}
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

	.notice ul {
		margin: 0;
		padding-inline-start: 1.25rem;
	}

	.layout {
		display: grid;
		gap: 2rem;
		align-items: start;
	}

	@media (min-width: 56rem) {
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
		flex-direction: row;
		align-items: center;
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

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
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
