<script module lang="ts">
	import { definePrimitive } from '@ui-sdk/core';
	import { createParts } from '@ui-sdk/svelte/primitive';

	// The agent snapshot lists only ui-sdk components, so plain text needs one. A slot with the name "label" gives the entry its label.
	const text = definePrimitive({
		name: 'text',
		state: () => ({}),
		api: () => ({}),
		slots: (slot) => ({ label: slot({}) })
	});
	const { Root, Label } = createParts(text, { label: 'span' });
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();
</script>

<Root><Label>{@render children()}</Label></Root>
