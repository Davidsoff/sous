<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		text: string;
		tone?: 'warning' | 'error';
	}

	let { text, tone = 'warning' }: Props = $props();
</script>

<span class="warning-text" data-tone={tone}><Icon name="alert" />{text}</span>

<style>
	.warning-text {
		display: inline-flex;
		align-items: baseline;
		gap: 0.25rem;
		color: var(--sous-warning);
		font-size: 0.875rem;
		font-weight: 700;
	}

	.warning-text[data-tone='error'] {
		color: var(--ui-destructive);
	}

	.warning-text :global(svg) {
		flex: none;
		position: relative;
		top: 0.16em;
		width: 1em;
		height: 1em;
	}
</style>
