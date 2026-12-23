<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/svelte/menu';
	import { toast } from '@ui-sdk/svelte/toast';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import { createConfirmDialog } from '#lib/components/confirm-dialog.svelte.ts';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import PantryItemDialog from '#lib/components/PantryItemDialog.svelte';
	import type { PantryItem } from '#lib/cooklang/pantry.ts';
	import { quantityText } from '#lib/cooklang/quantity.ts';
	import { api } from '#lib/ui/api.ts';
	import { inBackground } from '#lib/ui/background.ts';
	import { refresh } from '#lib/ui/kit.ts';
	import { mutate } from '#lib/ui/mutate.ts';
	import { actionLabel, groupPantry, itemId, pantryBadges, pantryDetails, sectionNames, type PantryItemBody } from '#lib/ui/pantry.ts';
	import { localIsoDate } from '#lib/ui/plan.ts';
	import { daysBetween, proto } from '#lib/prototype/days.ts';
	import DayTag from '#lib/prototype/DayTag.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let filter = $state('');
	let isEditorOpen = $state(false);
	let editing = $state<PantryItem | null>(null);
	const confirmDelete = createConfirmDialog();

	const items = $derived(data.pantry.items);
	const isLocked = $derived(data.pantry.error !== null);
	const groups = $derived(groupPantry(items, filter));
	const sections = $derived(sectionNames(items));
	// The server's clock may be in another time zone than the browser's.
	let browserToday = $state<string | null>(null);
	onMount(() => {
		browserToday = localIsoDate();
	});
	const today = $derived(new Date(`${browserToday ?? data.today}T00:00:00Z`));

	function openEditor(item: PantryItem | null) {
		editing = item;
		isEditorOpen = true;
	}

	async function save(item: PantryItemBody, original: { name: string; section: string } | null) {
		await api('/api/pantry', { json: { action: 'save', item, original } });
		toast.success(original ? `Saved ${item.name}` : `Added ${item.name} to the pantry`);
		await refresh();
	}

	async function remove(item: PantryItem) {
		const isYes = await confirmDelete({
			title: `Remove ${item.name} from the pantry?`,
			description: 'It’s taken out of config/pantry.conf. Its earlier versions stay in the git history.',
			confirmLabel: 'Remove from pantry',
			cancelLabel: 'Keep it',
			agentConfirm: `Removes ${item.name} (${item.section}) from the pantry`
		});
		if (!isYes) return;
		await mutate(() => api('/api/pantry', { json: { action: 'delete', name: item.name, section: item.section } }), {
			failure: `Couldn’t remove ${item.name}`,
			success: `Removed ${item.name} from the pantry`
		});
	}

	// The values of the menu items below.
	type PantryAction = 'edit' | 'delete';

	function run(action: PantryAction, item: PantryItem) {
		if (action === 'edit') openEditor(item);
		else inBackground(remove(item), `Couldn’t remove ${item.name}`);
	}
</script>

<PageHeader title="Pantry" description="What you have at home, with what’s running low or about to expire.">
	{#snippet actions()}
		<Button
			data-variant="solid"
			disabled={isLocked}
			onclick={() => {
				openEditor(null);
			}}
		>
			Add item
		</Button>
	{/snippet}
</PageHeader>

{#if data.pantry.error}
	<div class="problem" role="alert">
		<Icon name="alert" />
		<div>
			<h2>The pantry file can’t be read</h2>
			<p class="message">{data.pantry.error}</p>
			<p>Fix config/pantry.conf in the recipe repository. Editing is off until then.</p>
		</div>
	</div>
{:else if items.length === 0}
	<EmptyState
		icon="pantry"
		title="Your pantry is empty"
		description="Add what you have at home to see what’s running low or about to expire."
	>
		<Button
			onclick={() => {
				openEditor(null);
			}}
		>
			Add your first item
		</Button>
	</EmptyState>
{:else}
	<div class="filter">
		<Field>
			<FieldLabel>Filter</FieldLabel>
			<Input type="search" bind:value={filter} placeholder="Item or section" autocomplete="off" />
		</Field>
	</div>

	{#if groups.length === 0}
		<EmptyState icon="search" title={`Nothing matches “${filter.trim()}”`} description="Try another name or section." />
	{/if}

	{#each groups as group, index (group.name)}
		<section class="section" aria-labelledby={`pantry-section-${String(index)}`}>
			<h2 id={`pantry-section-${String(index)}`}>{group.name}</h2>
			<ul>
				{#each group.items as item (itemId(item))}
					{const badges = $derived(pantryBadges(item, today))}
					{const details = $derived(pantryDetails(item))}
					<li class="item">
						<div class="text">
							<div class="title">
								<span class="name">{item.name}</span>
								{#if item.quantity}
									<span class="quantity">{quantityText(item.quantity)}</span>
								{/if}
								{#each badges as badge (badge.text)}
									<span class="badge" data-tone={badge.tone}>{badge.text}</span>
								{/each}
							</div>
							{#if details.length > 0}
								<p class="details">{details.join(' · ')}</p>
							{/if}
						</div>
						{#if proto() && item.expire && daysBetween(data.today, item.expire) >= 0 && daysBetween(data.today, item.expire) < 7}
							<DayTag date={item.expire} what="Use by" />
						{/if}
						<Menu
							onAction={(action) => {
								run(action as PantryAction, item);
							}}
						>
							<MenuTrigger aria-label={actionLabel(item, items)} data-variant="ghost" data-size="sm">
								<Icon name="more" class="more-icon" />
							</MenuTrigger>
							<MenuContent align="end">
								<MenuItem value="edit">Edit</MenuItem>
								<MenuItem value="delete" destructive>Delete</MenuItem>
							</MenuContent>
						</Menu>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
{/if}

<PantryItemDialog bind:open={isEditorOpen} item={editing} {sections} onSave={save} />

<ConfirmDialog ask={confirmDelete} />

<style>
	.problem {
		display: flex;
		gap: 0.75rem;
		padding: 1rem 1.25rem;
		border: 1px solid var(--ui-destructive);
		border-radius: calc(var(--ui-radius) * 2);
		background: var(--sous-surface);
	}

	.problem :global(svg) {
		flex: none;
		color: var(--ui-destructive);
	}

	.problem h2 {
		font-size: 1.125rem;
		margin-bottom: 0.25rem;
	}

	.message {
		font-family: ui-monospace, monospace;
		font-size: 0.875rem;
		overflow-wrap: anywhere;
		margin-bottom: 0.5rem;
	}

	.filter {
		max-width: 22rem;
		margin-bottom: 1.5rem;
	}

	.section {
		margin-bottom: 2rem;
	}

	.section h2 {
		font-size: 1.25rem;
		text-transform: capitalize;
		padding-bottom: 0.375rem;
		border-bottom: 1px solid var(--ui-border);
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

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

	.text {
		display: grid;
		gap: 0.125rem;
		min-width: 0;
	}

	.title {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.25rem 0.5rem;
	}

	.name {
		font-weight: 600;
	}

	.quantity,
	.details {
		color: var(--ui-muted-foreground);
	}

	.details {
		font-size: 0.875rem;
	}

	.badge {
		padding: 0.0625rem 0.5rem;
		border: 1px solid currentcolor;
		border-radius: 999px;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--sous-warning);
	}

	.badge[data-tone='danger'] {
		color: var(--ui-destructive);
	}
</style>
