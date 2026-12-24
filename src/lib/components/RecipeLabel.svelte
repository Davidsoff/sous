<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { formatDuration } from '../cooklang/quantity';
	import type { RecipeSummary } from '../cooklang/types';
	import { recipeUrl } from '../ui/api';
	import DayLabel from './DayLabel.svelte';
	import Icon from './Icon.svelte';
	import RecipeImage from './RecipeImage.svelte';

	interface Props {
		recipe: RecipeSummary;
		planned: string[];
	}

	let { recipe, planned }: Props = $props();

	const id = $props.id();
	const time = $derived(formatDuration(recipe.totalTime));
	const describedBy = $derived(
		[...planned.map((date) => `${id}-${date}`), time && `${id}-time`, recipe.hasErrors && `${id}-errors`].filter(Boolean).join(' ')
	);
</script>

<div class="recipe-label">
	{#if planned.length > 0}
		<div class="days">
			{#each planned as date (date)}
				<span id="{id}-{date}"><DayLabel {date} meaning="Planned for" /></span>
			{/each}
		</div>
	{/if}
	{#if recipe.image}
		<div class="photo"><RecipeImage src={recipe.image} alt="" /></div>
	{/if}
	<div class="text">
		<Button>
			{#snippet render({ props })}
				<a {...props} class="name" href={recipeUrl(recipe.path)} aria-describedby={describedBy || undefined}>{recipe.title}</a>
			{/snippet}
		</Button>
		{#if time}<span class="time" id="{id}-time">{time}</span>{/if}
		{#if recipe.hasErrors}<span class="errors" id="{id}-errors"><Icon name="alert" />Has errors</span>{/if}
	</div>
</div>

<style>
	/* It is as wide as its name: the parent must not stretch it. */
	.recipe-label {
		position: relative;
		display: flex;
		width: fit-content;
		max-width: 100%;
		min-height: 3.25rem;
		overflow: hidden;
		border-radius: var(--sous-radius-label);
		background: var(--sous-label);
		color: var(--sous-label-text);
	}

	.recipe-label:has(.name:focus-visible) {
		outline: 3px solid var(--ui-ring);
		outline-offset: 2px;
	}

	.days {
		display: flex;
		flex: none;
		font-size: 1.125rem;
	}

	.days span {
		display: flex;
	}

	/* The day label is the colored end of the strip, so it is as high as the strip. */
	.days :global(.day-label) {
		display: grid;
		place-items: center;
		border-radius: 0;
	}

	.photo {
		position: relative;
		flex: none;
		width: 3.75rem;
	}

	/* The photo takes the height of the label and does not set it. */
	.photo :global(.recipe-image) {
		position: absolute;
		inset: 0;
		aspect-ratio: auto;
		border-radius: 0;
	}

	.text {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		align-content: center;
		gap: 0 0.75rem;
		min-width: 0;
		padding: 0.375rem 0.875rem;
	}

	/* Reset web.css's button look: here the link is the name on the label, and covers the label. */
	.name {
		display: block;
		min-width: 0;
		height: auto;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font-family: var(--sous-font-display);
		font-size: 1.75rem;
		font-stretch: var(--sous-heading-width);
		font-weight: var(--sous-heading-weight);
		line-height: 1.1;
		text-align: start;
		overflow-wrap: anywhere;
		white-space: normal;
	}

	.name::after {
		content: '';
		position: absolute;
		inset: 0;
	}

	.name:focus-visible {
		outline: none;
	}

	.recipe-label:hover .name {
		text-decoration: underline;
		text-decoration-thickness: 0.08em;
		text-underline-offset: 0.12em;
	}

	.time {
		color: var(--sous-label-muted);
		white-space: nowrap;
	}

	.errors {
		display: inline-flex;
		align-items: baseline;
		gap: 0.25rem;
		font-weight: 600;
		white-space: nowrap;
	}

	.errors :global(svg) {
		flex: none;
		align-self: center;
		width: 1rem;
		height: 1rem;
	}

	@media (width <= 40rem) {
		.recipe-label {
			min-height: 2.75rem;
		}

		.photo {
			width: 3rem;
		}

		.name {
			font-size: 1.375rem;
		}
	}

	@media print {
		.recipe-label {
			border: 1px solid var(--ui-border);
		}
	}
</style>
