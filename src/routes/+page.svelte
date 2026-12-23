<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input, InputClear, InputGroup } from '@ui-sdk/svelte/input';
	import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from '@ui-sdk/svelte/select';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import RecipeCard from '#lib/components/RecipeCard.svelte';
	import type { SortOrder } from '#lib/ui/search.ts';
	import { navigate } from '#lib/ui/kit.ts';
	import { countLabel, folderOptions, isFiltered, libraryHref, parseLibraryParams, SORT_OPTIONS, withCurrent } from '#lib/ui/library.ts';
	import { allTags, filterRecipes, searchIndex, type LibraryFilter } from '#lib/ui/search.ts';
	import { proto } from '#lib/prototype/days.ts';
	import LabelWall from '#lib/prototype/LabelWall.svelte';
	import ProtoLibrary from '#lib/prototype/Library.svelte';
	import Tonight from '#lib/prototype/Tonight.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const variant = $derived(proto()?.variant);

	const initial = parseLibraryParams(page.url.searchParams);
	let query = $state(initial.query);
	let folder = $state<string | null>(initial.folder ?? '');
	let tag = $state<string | null>(initial.tag ?? '');
	let sort = $state<SortOrder | null>(initial.sort);

	const filter = $derived<LibraryFilter>({ query, folder: folder || null, tag: tag || null, sort: sort ?? 'title' });
	const index = $derived(searchIndex(data.recipes));
	const results = $derived(filterRecipes(index, filter));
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

{#if variant === 'A'}<Tonight />{/if}
<PageHeader title="Recipes" />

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
{:else if variant === 'C'}
	<LabelWall recipes={data.recipes} {results} bind:query />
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
				<InputClear aria-label="Clear search" />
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

	{#if variant && results.length > 0}
		<ProtoLibrary recipes={results} {variant} />
	{:else if results.length > 0}
		<ul class="grid">
			{#each results as recipe (recipe.path)}
				<li><RecipeCard {recipe} /></li>
			{/each}
		</ul>
	{:else}
		<EmptyState icon="search" title="No recipes match" description="Try other words, or clear the filters to see all your recipes.">
			<Button onclick={clearFilters}>Clear filters</Button>
		</EmptyState>
	{/if}
{/if}

<style>
	.filters {
		display: grid;
		grid-template-columns: minmax(0, 2fr) repeat(auto-fit, minmax(10rem, 1fr));
		gap: 0.75rem 1rem;
		align-items: end;
	}

	.filters :global(.search [data-slot='input-group']) {
		width: 100%;
	}

	.filters :global(.search [data-slot='input-group'] > svg) {
		flex-shrink: 0;
		width: 1.125rem;
		height: 1.125rem;
		color: var(--ui-muted-foreground);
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
		font-size: 0.9375rem;
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
		gap: 1rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	@media (width <= 40rem) {
		.filters {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.filters :global(.search) {
			grid-column: 1 / -1;
		}
	}
</style>
