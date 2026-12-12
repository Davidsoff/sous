<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import type { IconName } from './icon-paths';

	interface Props {
		title: string;
		description?: string;
		icon?: IconName;
		children?: Snippet;
	}

	let { title, description, icon = 'pot', children }: Props = $props();
</script>

<div class="empty">
	<span class="icon"><Icon name={icon} /></span>
	<h2>{title}</h2>
	{#if description}
		<p>{description}</p>
	{/if}
	{#if children}
		<div class="actions">
			{@render children()}
		</div>
	{/if}
</div>

<style>
	.empty {
		display: grid;
		justify-items: center;
		gap: 0.75rem;
		padding: 3rem 1.5rem;
		border: 1px dashed var(--ui-border);
		border-radius: calc(var(--ui-radius) * 2);
		background: var(--sous-surface);
		text-align: center;
	}

	.icon {
		display: grid;
		place-items: center;
		width: 3.5rem;
		height: 3.5rem;
		border-radius: 50%;
		background: var(--sous-accent-soft);
		color: var(--ui-primary);
	}

	.icon :global(svg) {
		width: 1.75rem;
		height: 1.75rem;
	}

	h2 {
		font-size: 1.25rem;
	}

	p {
		max-width: 46ch;
		color: var(--ui-muted-foreground);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}
</style>
