<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/svelte/dialog';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { untrack } from 'svelte';
	import AgentText from '#lib/components/AgentText.svelte';
	import DialogActions from '#lib/components/DialogActions.svelte';
	import type { Product } from '#lib/cooklang/supermarket.ts';
	import { errorMessage } from '#lib/ui/api.ts';
	import { productDetails } from '#lib/ui/basket.ts';
	import ProductList from './ProductList.svelte';

	interface Props {
		open: boolean;
		item: string;
		supermarket: string;
		onSearch: (words: string) => Promise<Product[]>;
		onAccept: (product: Product) => Promise<void>;
		// For the address of a product. Without it, the dialog has only the search.
		onChoose: ((address: string) => Promise<void>) | undefined;
		finalFocus: () => HTMLElement | null;
	}

	let { open = $bindable(), item, supermarket, onSearch, onAccept, onChoose, finalFocus }: Props = $props();

	let words = $state('');
	let results = $state.raw<Product[] | null>(null);
	let address = $state('');
	let error = $state('');
	let isSearching = $state(false);

	$effect.pre(() => {
		if (!open) return;
		untrack(() => {
			words = item;
			results = null;
			address = '';
			error = '';
		});
	});

	async function search(event: SubmitEvent) {
		event.preventDefault();
		error = words.trim() ? '' : 'Type the words to search for.';
		results = null;
		if (error) return;
		isSearching = true;
		try {
			results = await onSearch(words);
		} catch (error_) {
			error = errorMessage(error_);
		}
		isSearching = false;
	}

	async function accept(product: Product) {
		error = '';
		try {
			await onAccept(product);
		} catch (error_) {
			error = errorMessage(error_);
			// A rejection keeps the dialog open.
			throw error_;
		}
	}

	async function choose(send: (address: string) => Promise<void>) {
		if (!address.trim()) throw new Error('Paste the address of a product.');
		await send(address);
	}
</script>

<Dialog bind:open>
	<DialogBackdrop />
	<DialogContent class="product-dialog" {finalFocus}>
		<div class="heading">
			<DialogTitle>Match {item} with a product</DialogTitle>
			<DialogDescription>Sous uses this product at {supermarket} for {item} on every list after this one.</DialogDescription>
		</div>
		<form onsubmit={search}>
			<Field class="search-field">
				<FieldLabel>Search words</FieldLabel>
				<Input bind:value={words} type="search" maxlength={200} autocomplete="off" />
			</Field>
			<Button type="submit">Find products</Button>
		</form>
		{#if isSearching}
			<p class="none" role="status">Searching…</p>
		{:else if results?.length === 0}
			<p class="none" role="status"><AgentText>No product has all these words in its name. Try other words.</AgentText></p>
		{:else if results}
			<ProductList label="Search results" products={results}>
				{#snippet button(product: Product)}
					<DialogClose data-size="sm" action={() => accept(product)}>
						Use <span class="visually-hidden">{product.name} {productDetails(product)}</span>
					</DialogClose>
				{/snippet}
			</ProductList>
		{/if}
		{#if onChoose}
			<Field>
				<FieldLabel>Product address</FieldLabel>
				<Input bind:value={address} inputmode="url" maxlength={2000} autocomplete="off" />
				<FieldDescription>
					If the search does not find the product, open it at {supermarket} in your browser, then copy its address and paste it here.
				</FieldDescription>
			</Field>
		{/if}
		<DialogActions bind:error confirmLabel="Use this product" action={onChoose && (() => choose(onChoose))} />
	</DialogContent>
</Dialog>

<style>
	:global(.product-dialog) {
		display: grid;
		gap: 1rem;
		width: min(32rem, calc(100vw - 2rem));
	}

	form {
		display: flex;
		align-items: flex-end;
		gap: 0.5rem;
	}

	form :global(.search-field) {
		flex: 1;
		min-width: 0;
	}

	.none {
		margin: 0;
	}

	.heading {
		display: grid;
		gap: 0.25rem;
	}
</style>
