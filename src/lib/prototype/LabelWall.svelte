<!-- PROTOTYPE (sous-69f), variant C: each recipe is a label as wide as its name. -->
<script lang="ts">
	import { Input } from '@ui-sdk/svelte/input';
	import { Field, FieldLabel } from '@ui-sdk/svelte/field';
	import { formatDuration } from '../cooklang/quantity';
	import type { RecipeSummary } from '../cooklang/types';
	import { recipeUrl } from '../ui/api';
	import { plannedOn } from './days';
	import DayTag from './DayTag.svelte';

	interface Props {
		recipes: RecipeSummary[];
		results: RecipeSummary[];
		query: string;
	}
	let { recipes, results, query = $bindable() }: Props = $props();
	const folders = $derived([...Map.groupBy(recipes, (r) => r.folder || 'Other')].toSorted(([a], [b]) => a.localeCompare(b)));
	const hits = $derived(new Set(results.map((r) => r.path)));
</script>

<div class="wall-search" role="search">
	<Field>
		<FieldLabel>Find a recipe by name, ingredient or tag</FieldLabel>
		<Input type="search" bind:value={query} autocomplete="off" placeholder="Try “leek”" />
	</Field>
	<p aria-live="polite">{query ? `${String(results.length)} of ${String(recipes.length)} recipes` : `${String(recipes.length)} recipes`}</p>
</div>

{#each folders as [folder, list] (folder)}
	<section class="wall">
		<h2>{folder}</h2>
		<ul>
			{#each list as recipe (recipe.path)}
				<li class="tag" data-miss={hits.has(recipe.path) ? undefined : true} inert={!hits.has(recipe.path)}>
					{#each plannedOn({ path: recipe.path }) as date (date)}<DayTag {date} />{/each}
					{#if recipe.image}<img src={recipe.image} alt="" loading="lazy" />{/if}
					<a data-slot="dish" href={recipeUrl(recipe.path)}>{recipe.title}</a>
					<span class="r-time">{formatDuration(recipe.totalTime) ?? ''}</span>
				</li>
			{/each}
		</ul>
	</section>
{/each}
