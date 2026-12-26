<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Checkbox, CheckboxIndicator } from '@ui-sdk/svelte/checkbox';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/svelte/menu';
	import Icon from '#lib/components/Icon.svelte';
	import WarningText from '#lib/components/WarningText.svelte';
	import type { Product, ReviewItem } from '#lib/cooklang/supermarket.ts';
	import { productDetails, type ProductPacks } from '#lib/ui/basket.ts';
	import { itemNotes } from '#lib/ui/shopping.ts';
	import PackCountInput from './PackCountInput.svelte';
	import ProductList from './ProductList.svelte';

	interface Props {
		item: ReviewItem;
		selected: boolean;
		// Undefined for an item without a product and for a deselected item.
		packs: ProductPacks | undefined;
		supermarket: string;
		// The page still searches the supermarket for the proposals of this item.
		isSearching?: boolean;
		onToggle: () => void;
		onPackCount: (packsId: string, count: number) => void;
		onChoose: () => void;
		// Accepts a proposal.
		onAccept: (product: Product) => Promise<void>;
		onNeverHere: () => void;
	}

	let { item, selected, packs, supermarket, isSearching = false, onToggle, onPackCount, onChoose, onAccept, onNeverHere }: Props = $props();

	const mark = $derived(`Never at ${supermarket}`);
	const notes = $derived([...(item.neverHere ? [mark] : []), ...itemNotes(item)]);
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
	<!-- A marked item needs no product until the user selects it. -->
	{#if selected || !item.neverHere}
		<div class="product">
			{#if item.product}
				<p class="product-name">
					{item.product.name}
					<span class="pack-size">{productDetails(item.product)}</span>
				</p>
			{:else}
				{#if item.goneProduct}
					<p class="product-name">
						<WarningText text={`${supermarket} no longer lists ${item.goneProduct}. Choose a different product.`} />
					</p>
				{/if}
				{#if isSearching}
					<p class="product-name pack-size">Searching {supermarket}…</p>
				{/if}
				{#if item.proposals && item.proposals.length > 0}
					<ProductList label={`Proposed products for ${item.name}`} products={item.proposals}>
						{#snippet button(product: Product)}
							<Button
								data-size="sm"
								data-variant={product === item.proposals?.[0] ? 'solid' : undefined}
								data-proposal-key={item.key}
								onclick={() => onAccept(product)}
							>
								Use <span class="visually-hidden">{product.name} {productDetails(product)} for {item.name}</span>
							</Button>
						{/snippet}
					</ProductList>
				{/if}
			{/if}
			{#if packs}
				<PackCountInput item={item.name} {packs} onChange={onPackCount} />
			{/if}
			<!-- One button for both texts, so that it keeps the focus after the user chose a product. -->
			<Button data-size="sm" data-choose-key={item.key} onclick={onChoose}>
				{item.product ? 'Change' : 'Choose'} product <span class="visually-hidden">for {item.name}</span>
			</Button>
		</div>
	{/if}
	<div class="actions">
		<Menu onAction={onNeverHere}>
			<MenuTrigger aria-label={`Actions for ${item.name}`} data-actions-key={item.key} data-variant="ghost" data-size="sm">
				<Icon name="more" class="more-icon" />
			</MenuTrigger>
			<MenuContent align="end">
				<MenuItem value="never-here">{item.neverHere ? `Remove “${mark}”` : mark}</MenuItem>
			</MenuContent>
		</Menu>
	</div>
</li>

<style>
	.item {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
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
		grid-column: 1 / -1;
		padding-left: 1.75rem;
	}

	.actions {
		grid-row: 1;
		grid-column: -2 / -1;
	}

	.actions :global(.more-icon) {
		width: 1.25rem;
		height: 1.25rem;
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
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
		}

		.product {
			grid-column: 2;
			padding-left: 0;
		}
	}
</style>
