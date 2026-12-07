<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { formatDuration } from '../cooklang/quantity';
	import type { RecipeSummary } from '../cooklang/types';
	import { recipeUrl } from '../ui/api';
	import { cardTags, folderLabel } from '../ui/library';
	import Icon from './Icon.svelte';
	import RecipeImage from './RecipeImage.svelte';

	interface Props {
		recipe: RecipeSummary;
	}

	let { recipe }: Props = $props();

	const id = $props.id();
	const time = $derived(formatDuration(recipe.totalTime));
	const tags = $derived(cardTags(recipe.tags));
</script>

<article class="card">
	<div class="photo">
		<RecipeImage src={recipe.image} alt="" />
		{#if recipe.hasErrors}
			<span class="warning" id="{id}-warning"><Icon name="alert" />Has errors</span>
		{/if}
	</div>
	<div class="body">
		<h2 class="title">
			<Button>
				{#snippet render({ props })}
					<a {...props} class="link" href={recipeUrl(recipe.path)} aria-describedby={recipe.hasErrors ? `${id}-warning` : undefined}>
						{recipe.title}
					</a>
				{/snippet}
			</Button>
		</h2>
		{#if recipe.description}
			<p class="description">{recipe.description}</p>
		{/if}
		{#if time !== null || recipe.folder}
			<p class="meta">
				{#if time}<span>{time}</span>{/if}
				{#if recipe.folder}<span class="folder">{folderLabel(recipe.folder)}</span>{/if}
			</p>
		{/if}
		{#if tags.shown.length > 0}
			<ul class="tags" aria-label="Tags">
				{#each tags.shown as tag (tag)}
					<li>{tag}</li>
				{/each}
				{#if tags.more > 0}
					<li class="more" aria-label="{tags.more} more">+{tags.more}</li>
				{/if}
			</ul>
		{/if}
	</div>
</article>

<style>
	.card {
		position: relative;
		display: grid;
		grid-template-rows: auto 1fr;
		height: 100%;
		overflow: hidden;
		border: 1px solid var(--ui-border);
		border-radius: calc(var(--ui-radius) * 1.5);
		background: var(--sous-surface);
		transition:
			border-color 120ms,
			box-shadow 120ms;
	}

	.card:hover {
		border-color: var(--ui-input);
		box-shadow: var(--ui-shadow);
	}

	.card:has(.link:focus-visible) {
		outline: 3px solid var(--ui-ring);
		outline-offset: 2px;
	}

	.photo {
		position: relative;
	}

	.photo :global(.recipe-image) {
		border-radius: 0;
	}

	.warning {
		position: absolute;
		top: 0.5rem;
		inset-inline-start: 0.5rem;
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.125rem 0.5rem;
		border-radius: 999px;
		background: var(--ui-background);
		color: var(--sous-warning);
		font-size: 0.8125rem;
		font-weight: 600;
	}

	.warning :global(svg) {
		width: 1rem;
		height: 1rem;
	}

	.body {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		padding: 0.75rem 1rem 1rem;
		min-width: 0;
	}

	.title {
		font-size: 1.1875rem;
	}

	/* Reset web.css's button look: here the link is the card's title, and covers the card. */
	.link {
		display: inline;
		height: auto;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ui-foreground);
		font: inherit;
		white-space: normal;
		text-align: start;
	}

	.link::after {
		content: '';
		position: absolute;
		inset: 0;
	}

	.link:focus-visible {
		outline: none;
	}

	.card:hover .link {
		color: var(--ui-primary);
	}

	.description {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		color: var(--ui-muted-foreground);
		font-size: 0.9375rem;
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.75rem;
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	.meta span + span::before {
		content: '·';
		margin-inline-end: 0.75rem;
	}

	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		margin: 0.25rem 0 0;
		padding: 0;
		list-style: none;
	}

	.tags li {
		padding: 0.0625rem 0.5rem;
		border-radius: 999px;
		background: var(--ui-muted);
		color: var(--ui-muted-foreground);
		font-size: 0.8125rem;
	}
</style>
