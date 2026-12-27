<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/svelte/collapsible';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { Switch, SwitchThumb } from '@ui-sdk/svelte/switch';
	import { toast } from '@ui-sdk/svelte/toast';
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import AgentText from '#lib/components/AgentText.svelte';
	import BasketQuestion from '#lib/components/BasketQuestion.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import { createConfirmDialog } from '#lib/components/confirm-dialog.svelte.ts';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MoveToAisleDialog from '#lib/components/MoveToAisleDialog.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import ServingsInput from '#lib/components/ServingsInput.svelte';
	import ShoppingItem from '#lib/components/ShoppingItem.svelte';
	import WarningText from '#lib/components/WarningText.svelte';
	import { quantityText } from '#lib/cooklang/quantity.ts';
	import type * as View from '#lib/cooklang/shopping-view.ts';
	import { recipeUrl } from '#lib/ui/api.ts';
	import { inBackground } from '#lib/ui/background.ts';
	import { basketUrl, damagedFillNotice, fillProblem } from '#lib/ui/basket.ts';
	import { refresh, refreshSync } from '#lib/ui/kit.ts';
	import { mutate, refreshOnStatus } from '#lib/ui/mutate.ts';
	import { weekTitle } from '#lib/cooklang/calendar.ts';
	import { createOnline } from '#lib/ui/online.svelte.ts';
	import { forgetFill, nextPart, openedItems, readFill, type OpenFill } from '#lib/ui/open-fill.ts';
	import { planUrl, servingsQuantity } from '#lib/ui/plan.ts';
	import {
		aisleOf,
		aisleOptions,
		arrangeGroups,
		basketGroups,
		countItems,
		isShownChecked,
		listServings,
		menuHint,
		menuWeek,
		splitItems,
		startAutoRefresh
	} from '#lib/ui/shopping.ts';
	import { ShoppingClient, type ShoppingChange } from '#lib/ui/shopping-client.ts';
	import { createToday } from '#lib/ui/today.svelte.ts';
	import type { PageProps } from './$types';
	import InBasketGroup from './InBasketGroup.svelte';

	let { data }: PageProps = $props();

	const AT_HOME = 'Already at home';

	// The view from a POST stays until the next full refresh: refreshSync() keeps data.view.
	const serverView = $derived(data.view);
	let view = $derived(serverView);
	const overrides = new SvelteMap<string, boolean>();
	const client = new ShoppingClient({
		onView: (result) => {
			view = result;
		},
		view: () => view
	});
	let isHideChecked = $state(false);
	let extraItems = $state('');
	let moving = $state<View.ShoppingItem | null>(null);
	let isMoveOpen = $state(false);
	const ask = createConfirmDialog();
	const storage = () => localStorage;
	// By the id of the supermarket.
	const openFills = new SvelteMap<string, OpenFill>();
	// The names of the supermarkets whose fill Sous cannot read.
	let damagedFills = $state.raw<string[]>([]);
	const today = createToday(() => data.today);
	const online = createOnline();
	const id = $props.id();

	const groups = $derived(arrangeGroups(view.aisles, overrides, isHideChecked));
	const atHomeGroup = $derived({ name: AT_HOME, items: view.atHome });
	const atHome = $derived(arrangeGroups([atHomeGroup], overrides, isHideChecked).at(0)?.items ?? []);
	// "Already at home" is not to buy, but Remove checked still counts it.
	const counts = $derived(countItems(view.aisles, overrides));
	const baskets = $derived(basketGroups(view));
	const checkedCount = $derived(counts.checked + countItems([atHomeGroup], overrides).checked);
	// Remove checked takes only loose items. Checked recipe ingredients stay.
	const checkedLooseCount = $derived(
		[...view.aisles.flatMap((group) => group.items), ...view.atHome].filter((item) => item.loose && isShownChecked(item, overrides)).length
	);
	const doneText = $derived.by(() => {
		if (counts.total > 0) return 'Everything is checked off.';
		if (view.inBasket.length > 0) return 'Nothing is left to buy. The rest is in a basket.';
		if (view.atHome.length === 0) return 'Nothing to buy yet.';
		// An order that arrived can cover an item without the pantry.
		const isPantryOnly = view.atHome.every((item) => item.uses.every((use) => use.covered));
		return isPantryOnly ? 'The pantry covers the whole list.' : 'Everything on the list is already at home.';
	});
	const fillOff = $derived(data.supermarkets.length > 0 ? fillProblem(online.current) : null);
	const listed = $derived(view.entries.filter((entry) => entry.kind !== 'item'));
	const problems = $derived([
		...view.missing.map((path) => `Can’t find the recipe ${path}. Remove it from the list, or restore the recipe.`),
		...view.warnings
	]);
	const isEmpty = $derived(view.entries.length === 0);
	const description = $derived(isEmpty ? undefined : `${String(counts.total - counts.checked)} of ${String(counts.total)} left to buy`);

	onMount(() => {
		for (const { id: supermarket, name } of data.supermarkets) {
			const { fill, isDamaged } = readFill(storage, supermarket);
			if (fill && nextPart(fill) === null) openFills.set(supermarket, fill);
			if (isDamaged) damagedFills = [...damagedFills, name];
		}
		return startAutoRefresh({
			refresh: () => client.run(refresh),
			busy: () => client.busy,
			onError: (error) => {
				console.warn('Could not refresh the shopping list', error);
			}
		});
	});

	function didSend(change: ShoppingChange, failure: string, success?: string): Promise<boolean> {
		return mutate(() => client.send(change), { failure, success, after: refreshSync });
	}

	// A list entry that is gone means that the page shows an old list.
	function didChangeEntry(change: ShoppingChange, failure: string): Promise<boolean> {
		const send = () => {
			return refreshOnStatus(
				[404],
				() => client.send(change),
				() => client.run(refresh)
			);
		};
		return mutate(send, { failure, after: refreshSync });
	}

	async function check(item: View.ShoppingItem, checked: boolean) {
		overrides.set(item.key, checked);
		const isSent = await didSend({ action: 'check', key: item.key, checked }, `Couldn’t ${checked ? 'check off' : 'uncheck'} ${item.name}`);
		if (overrides.get(item.key) === checked) overrides.delete(item.key);
		if (!isSent) await client.run(refresh);
	}

	async function orderArrived(supermarket: string, name: string) {
		await didSend({ action: 'order-arrived', supermarket }, `Couldn’t check off the order from ${name}`, `The order from ${name} arrived`);
	}

	async function putBack({ key, name }: View.ShoppingItem) {
		await didSend({ action: 'put-back', key }, `Couldn’t put ${name} back on the list`, `Put ${name} back on the list`);
	}

	async function addItems(event: SubmitEvent) {
		event.preventDefault();
		const items = splitItems(extraItems);
		if (items.length === 0) return;
		if (await didSend({ action: 'add-items', items }, 'Couldn’t add the items')) extraItems = '';
	}

	function recipeServings(path: string | null): number | null {
		/* v8 ignore next -- the server gives each listed recipe and menu a path */
		const key = path ?? '';
		return data.servings.get(key) ?? null;
	}

	async function setServings(entry: View.ListEntry, servings: number | null) {
		if (servings === null || servings <= 0 || servings === listServings(entry.quantity, recipeServings(entry.path))) return;
		await didChangeEntry(
			{ action: 'update', ref: entry.ref, quantity: servingsQuantity(servings) },
			`Couldn’t change the servings of ${entry.label}`
		);
	}

	async function clearList() {
		const isYes = await ask({
			title: 'Clear the shopping list?',
			description: `This removes every recipe, menu and item from the list, and all check-offs.${baskets.length > 0 ? ' It does not change the basket at the supermarket.' : ''}`,
			confirmLabel: 'Clear everything',
			agentConfirm: 'Removes every recipe and item from the shopping list'
		});
		if (!isYes || !(await didSend({ action: 'clear' }, 'Couldn’t clear the list'))) return;
		for (const supermarket of data.supermarkets) forgetFill(storage, supermarket.id);
		openFills.clear();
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

	async function removeEntry(entry: View.ListEntry) {
		const isYes = await ask({
			title: `Remove ${entry.label} from the list?`,
			description: 'Its ingredients leave the shopping list too.',
			confirmLabel: 'Remove from list',
			agentConfirm: `Removes ${entry.label} and its ingredients from the shopping list`
		});
		if (isYes) await didChangeEntry({ action: 'remove', ref: entry.ref }, `Couldn’t remove ${entry.label} from the list`);
	}

	// A shopping item that a recipe also needs keeps the recipe part, so the texts say what goes.
	async function removeItem(item: View.ShoppingItem) {
		const recipes = item.sources.join(', ');
		const isPartly = recipes !== '';
		const isYes = await ask(
			isPartly
				? {
						title: `Remove the ${item.name} you added by hand?`,
						description: `The amount for ${recipes} stays on the list.`,
						confirmLabel: 'Remove item',
						agentConfirm: `Removes the ${item.name} added by hand from the shopping list. The amount for ${recipes} stays.`
					}
				: {
						title: `Remove ${item.name} from the list?`,
						confirmLabel: 'Remove item',
						agentConfirm: `Removes ${item.name} from the shopping list`
					}
		);
		if (!isYes) return;
		await didSend(
			{ action: 'remove-loose-item', key: item.key },
			`Couldn’t remove ${item.name} from the list`,
			isPartly ? `Removed the ${item.name} you added by hand` : `Removed ${item.name} from the list`
		);
	}

	function startMove(item: View.ShoppingItem) {
		moving = item;
		isMoveOpen = true;
	}

	// The dialog stays mounted, and ui-sdk then returns focus to the first item that opened it (sous-f6x).
	// A move to another aisle makes a new actions button, so find the button when the dialog closes.
	function actionsButton(key: string) {
		return document.querySelector<HTMLElement>(`[data-item-key="${CSS.escape(key)}"]`);
	}

	async function moveTo({ key, name }: View.ShoppingItem, aisle: string) {
		// No toast on failure: MoveToAisleDialog shows the error.
		await client.send({ action: 'move-to-aisle', key, aisle });
		toast.success(`Moved ${name} to ${aisle}`);
		await refreshSync();
	}
</script>

<PageHeader title="Shopping list" {description}>
	{#snippet actions()}
		{#if !isEmpty}
			{#each data.supermarkets as supermarket (supermarket.id)}
				<Button disabled={fillOff !== null} focusableWhenDisabled aria-describedby={fillOff ? `${id}-fill-off` : undefined}>
					<!-- Without the preload on hover: Sous asks a supermarket for products only when a user opens the review. -->
					{#snippet render({ props })}
						<a {...props} href={basketUrl(supermarket.id)} data-sveltekit-preload-data="false">Fill basket at {supermarket.name}</a>
					{/snippet}
				</Button>
			{/each}
			<Button
				disabled={checkedCount === 0}
				onclick={() => {
					inBackground(removeChecked(), 'Couldn’t remove the checked items');
				}}
			>
				Remove checked
			</Button>
			<Button
				onclick={() => {
					inBackground(clearList(), 'Couldn’t clear the list');
				}}
			>
				Clear list
			</Button>
			{#if fillOff}
				<p id={`${id}-fill-off`} class="hint"><AgentText>{fillOff}</AgentText></p>
			{/if}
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

{#each damagedFills as name (name)}
	<div class="problems"><Notice role="alert" {...damagedFillNotice(name)} forAgents /></div>
{/each}

{#if problems.length > 0}
	<div class="problems">
		<Notice role="region" title="Problems with this list" messages={problems} />
	</div>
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
	{#each data.supermarkets as supermarket (supermarket.id)}
		{@const fill = openFills.get(supermarket.id)}
		{#if fill}
			<div class="question">
				<BasketQuestion
					{supermarket}
					items={openedItems(fill)}
					onAnswered={async () => {
						openFills.delete(supermarket.id);
						await client.run(refresh);
					}}
				/>
			</div>
		{/if}
	{/each}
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
						{#each group.items as item (item.key)}
							<ShoppingItem {item} today={today.date} onCheckedChange={check} onMove={startMove} onRemove={removeItem} />
						{/each}
					</ul>
				</section>
			{:else}
				<p class="all-done">{doneText}</p>
			{/each}
			{#each baskets as { supermarket, items } (supermarket)}
				{@const name = data.supermarketNames.get(supermarket) ?? supermarket}
				<InBasketGroup
					supermarket={name}
					items={items.map((each) => ({ ...each, checked: isShownChecked(each.item, overrides) }))}
					onCheckedChange={check}
					onArrived={() => orderArrived(supermarket, name)}
					onPutBack={putBack}
				/>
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
								{#each atHome as item (item.key)}
									<ShoppingItem {item} today={today.date} onCheckedChange={check} onMove={startMove} onRemove={removeItem} />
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
					<!-- By position: the ref changes with the amount, and a new row would lose the focus. -->
					{#each listed as entry, position (position)}
						{const servings = $derived(listServings(entry.quantity, recipeServings(entry.path)))}
						{const week = $derived(entry.kind === 'menu' && entry.path ? menuWeek(entry.path) : null)}
						<li class="entry">
							<div class="entry-text">
								{#if entry.kind === 'recipe' && entry.found && entry.path}
									<a href={recipeUrl(entry.path)}>{entry.label}</a>
								{:else}
									<span>{entry.label}</span>
								{/if}
								{#if !entry.found}
									<WarningText text="Not found" />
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
								<Button
									data-size="sm"
									onclick={() => {
										inBackground(removeEntry(entry), `Couldn’t remove ${entry.label} from the list`);
									}}
								>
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

{#if moving}
	{@const item = moving}
	<MoveToAisleDialog
		bind:open={isMoveOpen}
		item={item.name}
		current={aisleOf(view.aisles, item.key)}
		aisles={aisleOptions(data.aisles, view.aisles)}
		onMove={(aisle: string) => moveTo(item, aisle)}
		finalFocus={() => actionsButton(item.key)}
	/>
{/if}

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

	.question {
		margin-bottom: 1.5rem;
		padding: 1rem 1.25rem;
		border-radius: var(--sous-radius-panel);
		background: var(--sous-surface);
	}

	.problems {
		margin-bottom: 1.5rem;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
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
		padding: 1rem 1.25rem;
		border-radius: var(--sous-radius-panel);
		background: var(--sous-surface);
	}

	@media print {
		.group,
		.listed {
			padding: 0;
		}
	}

	.group h2,
	.listed h2 {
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
		margin: 0;
		color: var(--ui-muted-foreground);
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
