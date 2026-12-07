<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import type { ParsedRecipe, UnitSystem } from '../cooklang/types';
	import { recipeUrl } from '../ui/api';
	import { stepGroups } from '../ui/recipe-page';
	import { ingredientRows, stepPieces } from '../ui/recipe-view';
	import StepText from './StepText.svelte';

	interface Props {
		recipe: ParsedRecipe;
		factor?: number;
		units?: UnitSystem;
	}

	let { recipe, factor = 1, units = 'original' }: Props = $props();
	const uid = $props.id();

	const rows = $derived(ingredientRows(recipe, factor, units));
	const cookware = $derived(
		recipe.cookware.filter(
			(item, index) => recipe.cookware.findIndex((other) => other.name.toLowerCase() === item.name.toLowerCase()) === index
		)
	);
	const groups = $derived(stepGroups(recipe));
</script>

<div class="recipe-body">
	<section class="ingredients" aria-labelledby="{uid}-ingredients">
		<h2 id="{uid}-ingredients">Ingredients</h2>
		{#if rows.length > 0}
			<ul class="ingredient-list">
				{#each rows as row (row.key)}
					<li>
						<span class="amount">{row.amount ?? ''}</span>
						<span class="name">
							{#if row.reference}
								{@const reference = row.reference}
								<Button class="reference">
									{#snippet render({ props })}
										<a {...props} href={recipeUrl(reference)}>{row.name}</a>
									{/snippet}
								</Button>
							{:else}
								{row.name}
							{/if}
							{#if row.optional}<span class="optional">optional</span>{/if}
							{#if row.notes.length > 0}<span class="notes">{row.notes.join('; ')}</span>{/if}
						</span>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">No ingredients listed.</p>
		{/if}

		{#if cookware.length > 0}
			<h3>Cookware</h3>
			<ul class="cookware-list">
				{#each cookware as item (item.name)}
					<li>{item.name}</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="steps" aria-labelledby="{uid}-steps">
		<h2 id="{uid}-steps">Steps</h2>
		{#each groups as group (group.key)}
			{#if group.name}
				<h3 class="section-name">{group.name}</h3>
			{/if}
			<ol class="step-list" start={group.start}>
				{#each group.steps as item (item.number)}
					<li class="step">
						{#each item.notes as note, index (index)}
							<p class="note">{note}</p>
						{/each}
						<span class="number" aria-hidden="true">{item.number}</span>
						<p class="text"><StepText pieces={stepPieces(recipe, item.step, factor, units)} /></p>
					</li>
				{/each}
			</ol>
		{:else}
			<p class="empty">No steps yet.</p>
		{/each}
	</section>
</div>

<style>
	.recipe-body {
		display: grid;
		grid-template-columns: minmax(14rem, 1fr) 2fr;
		gap: 2rem;
		align-items: start;
	}

	@media (max-width: 48rem) {
		.recipe-body {
			grid-template-columns: 1fr;
		}
	}

	h2 {
		margin-bottom: 0.75rem;
	}

	h3 {
		margin: 1.25rem 0 0.5rem;
	}

	ul,
	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.ingredients {
		padding: 1rem 1.25rem;
		border: 1px solid var(--ui-border);
		border-radius: calc(var(--ui-radius) * 2);
		background: var(--sous-surface);
	}

	.ingredient-list li {
		display: grid;
		grid-template-columns: minmax(4.5rem, auto) 1fr;
		gap: 0.75rem;
		padding: 0.375rem 0;
		border-bottom: 1px solid var(--ui-border);
	}

	.ingredient-list li:last-child {
		border-bottom: 0;
	}

	.amount {
		color: var(--ui-primary);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.optional,
	.notes {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	.optional {
		margin-inline-start: 0.375rem;
		font-style: italic;
	}

	.notes {
		display: block;
	}

	.name :global(.reference) {
		display: inline;
		height: auto;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ui-primary);
		font: inherit;
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}

	.cookware-list {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
	}

	.cookware-list li {
		padding: 0.125rem 0.625rem;
		border-radius: 999px;
		background: var(--ui-muted);
		font-size: 0.875rem;
	}

	.step {
		display: grid;
		grid-template-columns: 2rem 1fr;
		gap: 0.25rem 0.75rem;
		padding: 0.75rem 0;
	}

	.note {
		grid-column: 1 / -1;
		padding: 0.5rem 0.75rem;
		border-inline-start: 3px solid var(--sous-warning);
		background: var(--ui-muted);
		color: var(--ui-foreground);
		font-size: 0.9375rem;
	}

	.number {
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border-radius: 50%;
		background: var(--ui-primary);
		color: var(--ui-primary-foreground);
		font-weight: 700;
	}

	.text {
		line-height: 1.65;
	}

	.empty {
		color: var(--ui-muted-foreground);
	}

	@media print {
		.recipe-body {
			grid-template-columns: 1fr 2fr;
			gap: 1.5rem;
		}

		.ingredients {
			border: 0;
			padding: 0;
		}

		.number {
			background: none;
			color: inherit;
			border: 1px solid currentColor;
		}
	}
</style>
