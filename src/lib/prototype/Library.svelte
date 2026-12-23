<!-- PROTOTYPE (sous-69f): the library results. A and B only; C has its own page. -->
<script lang="ts">
	import Icon from '../components/Icon.svelte';
	import RecipeImage from '../components/RecipeImage.svelte';
	import { formatDuration } from '../cooklang/quantity';
	import type { RecipeSummary } from '../cooklang/types';
	import { recipeUrl } from '../ui/api';
	import { plannedOn, type Variant } from './days';
	import DayTag from './DayTag.svelte';

	let { recipes, variant }: { recipes: RecipeSummary[]; variant: Variant } = $props();
</script>

<ul class={variant === 'A' ? 'shelf' : 'rows'}>
	{#each recipes as recipe (recipe.path)}
		<li class="r" data-empty={recipe.image ? undefined : true}>
			<div class="r-photo">
				{#if recipe.image}<RecipeImage src={recipe.image} alt="" />{:else if variant === 'B'}<Icon name="pot" />{/if}
			</div>
			<div class="r-label">
				{#each plannedOn({ path: recipe.path }) as date (date)}<DayTag {date} />{/each}
				<div class="r-text">
					<h2><a data-slot="dish" href={recipeUrl(recipe.path)}>{recipe.title}</a></h2>
					<p>
						<span class="r-time">{formatDuration(recipe.totalTime) ?? ''}</span>
						{#if variant === 'B'}<span>{recipe.tags.join(', ')}</span>{/if}
					</p>
				</div>
			</div>
			{#if variant === 'B'}<span class="r-folder">{recipe.folder}</span>{/if}
		</li>
	{/each}
</ul>
