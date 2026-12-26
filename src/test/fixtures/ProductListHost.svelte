<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import type { Product } from '../../lib/cooklang/supermarket';
	import ProductList from '../../routes/shopping/basket/[supermarket]/ProductList.svelte';

	interface Props {
		products: Product[];
		onUse: (product: Product) => void;
	}

	let { products, onUse }: Props = $props();
</script>

<ul>
	<li>
		Salt
		<ProductList label="Proposed products for Salt" {products}>
			{#snippet button(product: Product)}
				<Button
					onclick={() => {
						onUse(product);
					}}
				>
					Use {product.name}
				</Button>
			{/snippet}
		</ProductList>
	</li>
</ul>
