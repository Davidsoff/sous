<script lang="ts">
	import {
		AlertDialog,
		AlertDialogBackdrop,
		AlertDialogClose,
		AlertDialogContent,
		AlertDialogDescription,
		AlertDialogTitle,
		createConfirm
	} from '@ui-sdk/svelte/alert-dialog';
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/svelte/menu';
	import { toast } from '@ui-sdk/svelte/toast';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import PantryItemDialog from '#lib/components/PantryItemDialog.svelte';
	import type { PantryItem } from '#lib/cooklang/pantry.ts';
	import { quantityText } from '#lib/cooklang/quantity.ts';
	import { api, errorMessage } from '#lib/ui/api.ts';
	import { refresh } from '#lib/ui/kit.ts';
	import { actionLabel, groupPantry, itemId, pantryBadges, pantryDetails, sectionNames, type PantryItemBody } from '#lib/ui/pantry.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let filter = $state('');
	let editorOpen = $state(false);
	let editing = $state<PantryItem | null>(null);
	let removing = $state<PantryItem | null>(null);
	const confirmDelete = createConfirm();

	const items = $derived(data.pantry.items);
	const locked = $derived(data.pantry.error !== null);
	const groups = $derived(groupPantry(items, filter));
	const sections = $derived(sectionNames(items));
	const today = $derived(new Date(`${data.today}T00:00:00Z`));

	function openEditor(item: PantryItem | null) {
		editing = item;
		editorOpen = true;
	}

	async function save(item: PantryItemBody, original: { name: string; section: string } | null) {
		await api('/api/pantry', { json: { action: 'save', item, original } });
		toast.success(original ? `Saved ${item.name}` : `Added ${item.name} to the pantry`);
		await refresh();
	}

	async function remove(item: PantryItem) {
		removing = item;
		if (!(await confirmDelete())) return;
		try {
			await api('/api/pantry', { json: { action: 'delete', name: item.name, section: item.section } });
		} catch (error) {
			toast.error(`Couldn’t remove ${item.name}`, { description: errorMessage(error) });
			return;
		}
		toast.success(`Removed ${item.name} from the pantry`);
		await refresh();
	}

	function run(action: string, item: PantryItem) {
		if (action === 'edit') openEditor(item);
		else if (action === 'delete') void remove(item);
	}
</script>

<PageHeader title="Pantry" description="What you have at home, with what’s running low or about to expire.">
	{#snippet actions()}
		<Button data-variant="solid" disabled={locked} onclick={() => openEditor(null)}>Add item</Button>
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
	<EmptyState icon="pantry" title="Your pantry is empty" description="Add what you have at home to see what’s running low or about to expire.">
		<Button onclick={() => openEditor(null)}>Add your first item</Button>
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
		<section class="section" aria-labelledby={`pantry-section-${index}`}>
			<h2 id={`pantry-section-${index}`}>{group.name}</h2>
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
							{#if details.length}
								<p class="details">{details.join(' · ')}</p>
							{/if}
						</div>
						<Menu onAction={(action) => run(action, item)}>
							<MenuTrigger aria-label={actionLabel(item, items)} data-variant="ghost" data-size="sm">
								<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false">
									<circle cx="5" cy="12" r="1.75" />
									<circle cx="12" cy="12" r="1.75" />
									<circle cx="19" cy="12" r="1.75" />
								</svg>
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

<PantryItemDialog bind:open={editorOpen} item={editing} {sections} onSave={save} />

<AlertDialog controller={confirmDelete.controller}>
	<AlertDialogBackdrop />
	<AlertDialogContent>
		<AlertDialogTitle>Remove {removing?.name} from the pantry?</AlertDialogTitle>
		<AlertDialogDescription>It’s taken out of config/pantry.conf. Its earlier versions stay in the git history.</AlertDialogDescription>
		<div class="confirm-buttons">
			<AlertDialogClose>Keep it</AlertDialogClose>
			<AlertDialogClose value="confirm" data-agent-confirm={`Removes ${removing?.name} (${removing?.section}) from the pantry`}>
				Remove from pantry
			</AlertDialogClose>
		</div>
	</AlertDialogContent>
</AlertDialog>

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
		border: 1px solid currentColor;
		border-radius: 999px;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--sous-warning);
	}

	.badge[data-tone='danger'] {
		color: var(--ui-destructive);
	}

	.confirm-buttons {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
		margin-top: 1rem;
	}
</style>
