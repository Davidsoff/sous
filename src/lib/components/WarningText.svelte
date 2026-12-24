<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		text: string;
	}

	let { text }: Props = $props();
</script>

<span class="warning-text"><Icon name="alert" />{text}</span>

<style>
	.warning-text {
		display: inline-flex;
		align-items: flex-start;
		gap: 0.25rem;
		color: var(--sous-warning);
		font-size: 0.875rem;
		font-weight: 600;
	}

	.warning-text :global(svg) {
		flex: none;
		width: 1em;
		height: 1em;
		margin-top: 0.25em;
	}
</style>
