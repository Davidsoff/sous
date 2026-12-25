<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		src: string | null | undefined;
		alt: string;
		aspect?: string;
		loading?: 'lazy' | 'eager';
	}

	let { src, alt, aspect = '4 / 3', loading = 'lazy' }: Props = $props();

	let failed = $state<string | null>(null);
	const photo = $derived(src && src !== failed ? src : null);
</script>

<div class="recipe-image" style:--sous-image-aspect={aspect}>
	{#if photo}
		<img src={photo} {alt} {loading} decoding="async" onerror={() => (failed = photo)} />
	{:else}
		<div class="placeholder" data-placeholder aria-hidden="true">
			<Icon name="pot" />
		</div>
	{/if}
</div>

<style>
	.recipe-image {
		position: relative;
		overflow: hidden;
		aspect-ratio: var(--sous-image-aspect);
		border-radius: min(var(--sous-radius-panel), 12%);
		background: var(--ui-muted);
	}

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.placeholder {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		color: var(--ui-muted-foreground);
	}

	.placeholder :global(svg) {
		width: min(30%, 4rem);
		height: auto;
	}
</style>
