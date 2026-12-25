<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Checkbox, CheckboxIndicator } from '@ui-sdk/svelte/checkbox';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import WarningText from '#lib/components/WarningText.svelte';
	import type { Product, ReviewItem } from '#lib/cooklang/supermarket.ts';
	import { productDetails } from '#lib/ui/basket.ts';
	import { itemNotes } from '#lib/ui/shopping.ts';
	import PackCountInput from './PackCountInput.svelte';
	import ProductList from './ProductList.svelte';

	interface Props {
		item: ReviewItem;
		selected: boolean;
		packCount: number;
		onToggle: () => void;
		onPackCount: (count: number) => void;
		onChoose: () => void;
		// Accepts a proposal.
		onAccept: (product: Product) => Promise<void>;
	}

	let { item, selected, packCount, onToggle, onPackCount, onChoose, onAccept }: Props = $props();

	const notes = $derived(itemNotes(item));
</script>

<li class="item">
	<Field class="field">
		<Checkbox checked={selected} onCheckedChange={onToggle}>
			<CheckboxIndicator />
		</Checkbox>
		<div class="text">
			<FieldLabel class="name">{item.name}</FieldLabel>
			{#if notes.length > 0}
				<FieldDescription class="notes">{notes.join(' · ')}</FieldDescription>
			{/if}
		</div>
	</Field>
	<div class="product">
		{#if item.product}
			<p class="product-name">
				{item.product.name}
				<span class="pack-size">{productDetails(item.product)}</span>
			</p>
			<PackCountInput label={`Packs for ${item.name}`} {packCount} onChange={onPackCount} />
		{:else}
			{#if item.goneProduct}
				<p class="product-name">
					<WarningText text={`The supermarket no longer lists ${item.goneProduct}. Choose a different product.`} />
				</p>
			{/if}
			{#if item.proposals.length > 0}
				<ProductList label={`Proposed products for ${item.name}`} products={item.proposals}>
					{#snippet button(product: Product)}
						<Button
							data-size="sm"
							data-variant={product === item.proposals[0] ? 'solid' : undefined}
							data-proposal-key={item.key}
							onclick={() => onAccept(product)}
						>
							Use <span class="visually-hidden">{product.name} {productDetails(product)} for {item.name}</span>
						</Button>
					{/snippet}
				</ProductList>
			{/if}
		{/if}
		<!-- One button for both texts, so that it keeps the focus after the user chose a product. -->
		<Button data-size="sm" data-choose-key={item.key} onclick={onChoose}>
			{item.product ? 'Change' : 'Choose'} product <span class="visually-hidden">for {item.name}</span>
		</Button>
	</div>
</li>

<style>
	.item {
		display: grid;
		gap: 0.5rem 1.5rem;
		padding: 0.75rem 0;
		border-bottom: 1px solid var(--ui-border);
	}

	.item:last-child {
		border-bottom: none;
	}

	.item :global(.field) {
		flex-direction: row;
		align-items: flex-start;
		gap: 0.75rem;
	}

	.item :global([data-slot='checkbox']) {
		flex: none;
		margin-top: 0.125rem;
	}

	.text {
		display: grid;
		flex: 1;
		gap: 0.125rem;
		min-width: 0;
	}

	.item :global(.name) {
		font-size: 1.125rem;
		font-weight: 600;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}

	.item :global(.notes) {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	.product {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		padding-left: 1.75rem;
	}

	.product-name {
		flex: 1 0 100%;
		margin: 0;
		overflow-wrap: anywhere;
	}

	.pack-size {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	@media (width > 40rem) {
		.item {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		}

		.product {
			padding-left: 0;
		}
	}
</style>
