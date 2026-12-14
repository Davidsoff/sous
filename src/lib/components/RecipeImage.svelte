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
		border-radius: var(--ui-radius);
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
		background:
			radial-gradient(circle at 30% 25%, var(--sous-accent-soft), transparent 60%),
			linear-gradient(135deg, var(--ui-muted), var(--sous-accent-soft));
		color: color-mix(in oklab, var(--ui-primary) 55%, transparent);
	}

	.placeholder :global(svg) {
		width: min(30%, 4rem);
		height: auto;
	}
</style>
