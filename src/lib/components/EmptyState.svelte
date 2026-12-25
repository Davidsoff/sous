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
		border-radius: var(--sous-radius-panel);
		background: var(--sous-surface);
		text-align: center;
	}

	.icon {
		display: grid;
	}

	.icon :global(svg) {
		width: 2.5rem;
		height: 2.5rem;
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
