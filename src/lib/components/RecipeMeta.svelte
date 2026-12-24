<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import type { ParsedRecipe } from '../cooklang/types';
	import { metaFacts, sourceInfo } from '../ui/recipe-page';
	import Icon from './Icon.svelte';

	interface Props {
		recipe: ParsedRecipe;
		factor?: number;
		showServings?: boolean;
	}

	let { recipe, factor = 1, showServings = true }: Props = $props();

	const servings = $derived(showServings && recipe.meta.servings ? recipe.meta.servings * factor : null);
	const facts = $derived(metaFacts(recipe.meta, servings));
	const source = $derived(sourceInfo(recipe.meta));
</script>

<div class="recipe-meta">
	{#if facts.length > 0}
		<dl class="facts">
			{#each facts as fact (fact.key)}
				<div class="fact">
					<dt>{fact.label}</dt>
					<dd>{fact.value}</dd>
				</div>
			{/each}
		</dl>
	{/if}

	{#if source}
		<p class="source">
			Source:
			{#if source.href}
				{@const href = source.href}
				<Button>
					{#snippet render({ props })}
						<a {...props} class="source-link" {href} rel="noopener noreferrer external" target="_blank">{source.text}</a>
					{/snippet}
				</Button>
			{:else}
				{source.text}
			{/if}
		</p>
	{/if}

	{#if recipe.meta.tags.length > 0}
		<ul class="tags" aria-label="Tags">
			{#each recipe.meta.tags as tag (tag)}
				<li>{tag}</li>
			{/each}
		</ul>
	{/if}

	{#if recipe.warnings.length > 0}
		<div class="warnings" role="note" aria-label="Problems in this recipe" data-print-hide>
			<Icon name="alert" class="warning-icon" />
			<div>
				<p class="warnings-title">Some lines of this recipe couldn’t be read</p>
				<ul>
					{#each recipe.warnings as warning, index (index)}
						<li>{warning}</li>
					{/each}
				</ul>
			</div>
		</div>
	{/if}
</div>

<style>
	.recipe-meta {
		display: grid;
		gap: 0.875rem;
	}

	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 1.75rem;
		margin: 0;
	}

	.fact {
		display: grid;
	}

	dt {
		color: var(--ui-muted-foreground);
		font-size: 0.9375rem;
	}

	dd {
		margin: 0;
		font-family: var(--sous-font-display);
		font-size: 1.5rem;
		font-stretch: var(--sous-heading-width);
		font-weight: var(--sous-heading-weight);
		line-height: 1.15;
	}

	.source {
		color: var(--ui-muted-foreground);
	}

	/* Reset web.css's button look: the source stays a plain link, as app.css styles one. */
	.source-link {
		display: inline;
		height: auto;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
		color: var(--ui-primary);
		font: inherit;
		white-space: normal;
		user-select: auto;
		text-decoration: underline;
		text-decoration-color: color-mix(in oklab, currentcolor 45%, transparent);
		text-underline-offset: 0.2em;
	}

	.source-link:hover {
		text-decoration-color: currentcolor;
	}

	.tags {
		margin: 0;
		padding: 0;
		color: var(--ui-muted-foreground);
		list-style: none;
	}

	.tags li {
		display: inline;
	}

	.tags li:not(:last-child)::after {
		content: ', ';
	}

	.warnings {
		display: flex;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
		border: 1px solid var(--sous-warning);
		border-radius: var(--ui-radius);
		background: var(--ui-muted);
		color: var(--ui-foreground);
	}

	.warnings :global(.warning-icon) {
		flex: none;
		color: var(--sous-warning);
	}

	.warnings-title {
		color: var(--sous-warning);
		font-weight: 700;
	}

	.warnings ul {
		margin: 0.25rem 0 0;
		padding-inline-start: 1.25rem;
		font-size: 0.9375rem;
	}

	/* With nothing left to print, the empty box would still take a gap in the page's layout. */
	@media print {
		dd {
			font-size: 1.125rem;
		}

		.source-link {
			color: inherit;
			text-decoration: none;
		}

		.recipe-meta:not(:has(> :not([data-print-hide]))) {
			display: none;
		}
	}
</style>
