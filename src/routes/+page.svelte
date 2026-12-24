<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input, InputClear, InputGroup } from '@ui-sdk/svelte/input';
	import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from '@ui-sdk/svelte/select';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import RecipeLabel from '#lib/components/RecipeLabel.svelte';
	import { navigate } from '#lib/ui/kit.ts';
	import {
		countLabel,
		folderOptions,
		groupByFolder,
		isFiltered,
		libraryHref,
		parseLibraryParams,
		SORT_OPTIONS,
		withCurrent
	} from '#lib/ui/library.ts';
	import { plannedDates } from '#lib/ui/plan.ts';
	import { allTags, filterRecipes, searchIndex, type LibraryFilter, type SortOrder } from '#lib/ui/search.ts';
	import { createToday } from '#lib/ui/today.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const id = $props.id();

	const initial = parseLibraryParams(page.url.searchParams);
	let query = $state(initial.query);
	let folder = $state<string | null>(initial.folder ?? '');
	let tag = $state<string | null>(initial.tag ?? '');
	let sort = $state<SortOrder | null>(initial.sort);

	const filter = $derived<LibraryFilter>({ query, folder: folder || null, tag: tag || null, sort: sort ?? 'title' });
	const index = $derived(searchIndex(data.recipes));
	const results = $derived(filterRecipes(index, filter));
	const isGrouped = $derived(filter.sort === 'title' && data.folders.length > 0);
	const groups = $derived(isGrouped ? groupByFolder(results) : [{ folder: '', label: '', recipes: results }]);
	const today = createToday(() => data.today);
	const space = ' ';
	const hasFilter = $derived(isFiltered(filter));
	const folders = $derived(folderOptions(data.folders, filter.folder));
	const tags = $derived(withCurrent(allTags(data.recipes), filter.tag));
	const folderItems = $derived([{ value: '', label: 'All folders' }, ...folders.map(({ value, label }) => ({ value, label }))]);
	const tagItems = $derived([{ value: '', label: 'All tags' }, ...tags.map((value) => ({ value, label: value }))]);

	// Our own navigations are in flight: skip adopting the URL until they land, so typing isn't undone.
	let ownNavigations = 0;

	// Read the URL on each run, also when adoptFilter skips it, so the effect runs again on a later back or forward navigation.
	$effect(() => {
		adoptFilter(parseLibraryParams(page.url.searchParams));
	});

	function adoptFilter(next: LibraryFilter) {
		if (ownNavigations > 0) return;
		query = next.query;
		folder = next.folder ?? '';
		tag = next.tag ?? '';
		sort = next.sort;
	}

	async function show(next: LibraryFilter, shouldReplace: boolean) {
		const href = libraryHref(next);
		if (href === `${page.url.pathname}${page.url.search}`) return;
		ownNavigations++;
		try {
			await navigate(href, { replace: shouldReplace, reset: false });
		} finally {
			ownNavigations--;
		}
	}

	function clearFilters() {
		query = '';
		folder = '';
		tag = '';
		return show({ ...filter, query: '', folder: null, tag: null }, false);
	}
</script>

<!-- The search field comes first: only an empty library shows its title. -->
<div class={{ 'visually-hidden': data.recipes.length > 0 }}>
	<PageHeader title="Recipes" />
</div>

{#if data.recipes.length === 0}
	<EmptyState icon="recipes" title="No recipes yet" description="Write your first recipe in Cooklang, or import one from a website.">
		<Button data-variant="solid">
			{#snippet render({ props })}
				<a {...props} href="/new"><Icon name="plus" /><span>Write a recipe</span></a>
			{/snippet}
		</Button>
		<Button>
			{#snippet render({ props })}
				<a {...props} href="/import"><Icon name="import" /><span>Import a recipe</span></a>
			{/snippet}
		</Button>
	</EmptyState>
{:else}
	<div class="filters" role="search" aria-label="Filter recipes">
		<Field class="search">
			<FieldLabel>Search recipes</FieldLabel>
			<InputGroup>
				<Icon name="search" />
				<Input
					type="search"
					placeholder="Title, ingredient, tag…"
					autocomplete="off"
					bind:value={query}
					onValueChange={(value) => show({ ...filter, query: value }, true)}
				/>
				<InputClear aria-label="Clear search"><Icon name="close" /></InputClear>
			</InputGroup>
		</Field>

		{#if folders.length > 0}
			<Field>
				<FieldLabel>Folder</FieldLabel>
				<Select
					items={folderItems}
					presentation="auto"
					bind:value={folder}
					onValueChange={(value) => show({ ...filter, folder: value || null }, false)}
				>
					<SelectTrigger><SelectValue /></SelectTrigger>
					<SelectContent>
						<SelectItem value="">All folders<SelectItemIndicator /></SelectItem>
						{#each folders as option (option.value)}
							<SelectItem value={option.value}>
								{#if option.parent}<span class="parent">{option.parent} /</span>{space}{/if}{option.name}<SelectItemIndicator />
							</SelectItem>
						{/each}
					</SelectContent>
				</Select>
			</Field>
		{/if}

		{#if tags.length > 0}
			<Field>
				<FieldLabel>Tag</FieldLabel>
				<Select
					items={tagItems}
					presentation="auto"
					bind:value={tag}
					onValueChange={(value) => show({ ...filter, tag: value || null }, false)}
				>
					<SelectTrigger><SelectValue /></SelectTrigger>
					<SelectContent>
						{#each tagItems as item (item.value)}
							<SelectItem value={item.value}>{item.label}<SelectItemIndicator /></SelectItem>
						{/each}
					</SelectContent>
				</Select>
			</Field>
		{/if}

		<Field>
			<FieldLabel>Sort by</FieldLabel>
			<Select
				items={SORT_OPTIONS}
				presentation="auto"
				bind:value={sort}
				onValueChange={(value) => show({ ...filter, sort: value ?? 'title' }, false)}
			>
				<SelectTrigger><SelectValue /></SelectTrigger>
				<SelectContent>
					{#each SORT_OPTIONS as option (option.value)}
						<SelectItem value={option.value}>{option.label}<SelectItemIndicator /></SelectItem>
					{/each}
				</SelectContent>
			</Select>
		</Field>
	</div>

	<div class="summary">
		<p class="count" aria-live="polite">{countLabel(results.length, data.recipes.length)}</p>
		{#if hasFilter && results.length > 0}
			<Button onclick={clearFilters}>Clear filters</Button>
		{/if}
	</div>

	{#if results.length > 0}
		{#if data.currentWeeks.error}
			<div class="plan-error" data-print-hide>
				<Notice role="note" tone="error" title="Couldn’t read this week’s plan" messages={[data.currentWeeks.error]} />
			</div>
		{/if}
		{#each groups as group, groupIndex (group.folder)}
			<section class={{ folder: group.label }} aria-labelledby={group.label ? `${id}-${String(groupIndex)}` : undefined}>
				{#if group.label}<h2 id="{id}-{groupIndex}">{group.label}</h2>{/if}
				<ul class="wall">
					{#each group.recipes as recipe (recipe.path)}
						<li><RecipeLabel {recipe} planned={plannedDates(data.currentWeeks.weeks, today.date, recipe.path)} /></li>
					{/each}
				</ul>
			</section>
		{/each}
	{:else}
		<EmptyState icon="search" title="No recipes match" description="Try other words, or clear the filters to see all your recipes.">
			<Button onclick={clearFilters}>Clear filters</Button>
		</EmptyState>
	{/if}
{/if}

<style>
	.filters {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 14rem)) minmax(0, 1fr);
		gap: 1rem;
		align-items: end;
	}

	.filters :global(.search) {
		grid-column: 1 / -1;
	}

	.filters :global(.search [data-slot='input-group']) {
		gap: 0.5rem;
		width: 100%;
		height: auto;
		padding-inline: 0.75rem;
	}

	.filters :global(.search [data-slot='input']) {
		min-width: 0;
		padding-block: 0.375rem 0.5rem;
		font-family: var(--sous-font-display);
		font-size: clamp(2rem, 1.4rem + 2.4vw, 3.25rem);
		font-stretch: var(--sous-title-width);
		font-weight: 700;
		line-height: 1.1;
	}

	.filters :global(.search [data-slot='input-group'] > svg) {
		flex-shrink: 0;
		width: clamp(1.5rem, 1.2rem + 1.2vw, 2.25rem);
		height: auto;
		color: var(--ui-muted-foreground);
	}

	.filters :global(.search [data-slot='input-clear']) {
		width: 2.25rem;
		height: 2.25rem;
	}

	.parent {
		color: var(--ui-muted-foreground);
	}

	.summary {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		min-height: calc(var(--ui-spacing) * 8);
		margin: 1.25rem 0 1rem;
	}

	.count {
		color: var(--ui-muted-foreground);
	}

	.plan-error {
		margin-bottom: 1rem;
	}

	.folder {
		display: grid;
		grid-template-columns: 8rem minmax(0, 1fr);
		gap: 1rem;
		padding: 1.125rem 0 1.375rem;
		border-top: 1px solid var(--ui-border);
	}

	/* On the line of the first row of names. */
	.folder h2 {
		padding-top: 0.75rem;
		text-wrap: wrap;
	}

	.wall {
		display: flex;
		flex-wrap: wrap;
		gap: 0.625rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.wall li {
		max-width: 100%;
	}

	@media (width <= 48rem) {
		.folder {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.5rem;
		}

		.folder h2 {
			padding-top: 0;
		}
	}

	@media (width <= 40rem) {
		.filters {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 0.75rem;
		}
	}
</style>
