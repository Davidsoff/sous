<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import type { BasketReview, FilledItem } from '../cooklang/supermarket';
	import { api } from '../ui/api';
	import { mutate } from '../ui/mutate';
	import { forgetFill } from '../ui/open-fill';
	import AgentText from './AgentText.svelte';

	interface Props {
		supermarket: BasketReview['supermarket'];
		items: FilledItem[];
		// The products that the question names.
		products?: string;
		// Runs after each answer. Load the page data again here, because "Yes" changes the shopping list.
		onAnswered: () => Promise<void>;
	}

	let { supermarket, items, products = 'the products', onAnswered }: Props = $props();
	const id = $props.id();

	async function finish() {
		forgetFill(() => localStorage, supermarket.id);
		await onAnswered();
	}

	async function confirm() {
		await mutate(() => api(`/api/supermarkets/${supermarket.id}`, { json: { action: 'confirm', items } }), {
			failure: 'Couldn’t mark the items as in basket',
			success: `The items are in basket at ${supermarket.name}`,
			after: finish
		});
	}
</script>

<div class="question" role="group" aria-labelledby={id}>
	<p {id}><AgentText>Are {products} in your basket at {supermarket.name}?</AgentText></p>
	<div class="answers">
		<Button data-variant="solid" aria-describedby={id} onclick={confirm}>Yes, mark as in basket</Button>
		<Button aria-describedby={id} onclick={finish}>No, keep on the list</Button>
	</div>
</div>

<style>
	.question {
		display: grid;
		gap: 0.75rem;
	}

	p {
		margin: 0;
		font-weight: 600;
	}

	.answers {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 0.75rem;
	}
</style>
