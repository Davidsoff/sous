<script lang="ts">
	import Notice from './Notice.svelte';

	interface Props {
		message: string;
	}

	let { message }: Props = $props();
</script>

<Notice role="note" tone="error" title="Couldn’t read this week’s plan" messages={[message]} />
