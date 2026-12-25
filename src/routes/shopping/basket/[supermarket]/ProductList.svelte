<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Product } from '#lib/cooklang/supermarket.ts';
	import { productDetails } from '#lib/ui/basket.ts';

	interface Props {
		label: string;
		products: Product[];
		// The button that uses the product.
		button: Snippet<[Product]>;
	}

	let { label, products, button }: Props = $props();
</script>

<!-- Not a list: an agent finds the controls of a shopping item by its row, and a list item in the row is a row of its own. -->
<div class="products" role="group" aria-label={label}>
	{#each products as product (product.id)}
		<div class="product">
			<span class="text">
				{product.name}
				<span class="details">{productDetails(product)}</span>
			</span>
			{@render button(product)}
		</div>
	{/each}
</div>

<style>
	.products {
		display: grid;
		flex: 1 0 100%;
		gap: 0.5rem;
		min-width: 0;
	}

	.product {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.text {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.details {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}
</style>
