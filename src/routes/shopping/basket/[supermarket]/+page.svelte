<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { tick } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import AgentText from '#lib/components/AgentText.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import type { BasketFill, BasketReview, Product, ProductSearch, ReviewItem as Item } from '#lib/cooklang/supermarket.ts';
	import { api, ApiError } from '#lib/ui/api.ts';
	import { showFailure } from '#lib/ui/background.ts';
	import { packCountOf, reviewedItems, reviewProblem } from '#lib/ui/basket.ts';
	import { refresh, refreshSync } from '#lib/ui/kit.ts';
	import { mutate } from '#lib/ui/mutate.ts';
	import { createOnline } from '#lib/ui/online.svelte.ts';
	import type { PageProps } from './$types';
	import BasketLinks from './BasketLinks.svelte';
	import ProductDialog from './ProductDialog.svelte';
	import ReviewItem from './ReviewItem.svelte';

	let { data }: PageProps = $props();

	// The review from a POST stays until the next full refresh: refreshSync() keeps data.review.
	const serverReview = $derived(data.review);
	let review = $derived(serverReview);
	const { items, supermarket } = $derived(review);
	// The items that the user selected or deselected. Each other item starts selected, unless it is marked as never here.
	const choices = new SvelteMap<string, boolean>();
	const isSelected = (item: Item) => choices.get(item.key) ?? !item.neverHere;
	const packCounts = new SvelteMap<string, number>();
	let fill = $state.raw<BasketFill | null>(null);
	let choosing = $state.raw<Item | null>(null);
	let isChooseOpen = $state(false);
	const online = createOnline();
	const id = $props.id();

	const selected = $derived(items.filter((item) => isSelected(item)));
	const deselected = $derived(new Set(items.filter((item) => !isSelected(item)).map((item) => item.key)));
	const description = $derived(items.length > 0 ? `${String(selected.length)} of ${String(items.length)} items selected` : undefined);
	const problem = $derived(reviewProblem(online.current, selected));

	function toggle(item: Item) {
		choices.set(item.key, !isSelected(item));
	}

	function send<T>(json: object): Promise<T> {
		return api<T>(`/api/supermarkets/${supermarket.id}`, { json });
	}

	function startChoose(item: Item) {
		choosing = item;
		isChooseOpen = true;
	}

	// No toast on failure: ProductDialog shows the error.
	async function chooseProduct(key: string, address: string) {
		await showReview(key, await send<BasketReview>({ action: 'match', key, address }));
	}

	function accept(key: string, product: Product) {
		return send<BasketReview>({ action: 'accept', key, productId: product.id });
	}

	async function search(key: string, words: string) {
		const { products } = await send<ProductSearch>({ action: 'search', key, words });
		return products;
	}

	async function showReview(key: string, next: BasketReview) {
		review = next;
		// The count was for the packs of the old product.
		packCounts.delete(key);
		await refreshSync();
	}

	// The matched item moves down, so the focus goes to the new item that takes its place.
	async function acceptProposal(item: Item, product: Product) {
		const place = items.indexOf(item);
		await mutate(() => accept(item.key, product), {
			failure: `Couldn’t match ${item.name}`,
			after: async (next) => {
				await showReview(item.key, next);
				await tick();
				const undecided = next.items.filter((each) => each.product === null && !each.neverHere);
				const { key } = undecided.at(place) ?? undecided.at(-1) ?? item;
				(proposalButton(key) ?? chooseButton(key))?.focus();
			}
		});
	}

	async function setNeverHere({ key, name, neverHere }: Item) {
		await mutate(() => send<BasketReview>({ action: 'set-never-here', key, neverHere: !neverHere }), {
			failure: `Couldn’t change ${name}`,
			after: async (next) => {
				review = next;
				choices.delete(key);
				await tick();
				// A row that moves loses the focus.
				if (document.activeElement === document.body) {
					document.querySelector<HTMLElement>(`[data-actions-key="${CSS.escape(key)}"]`)?.focus();
				}
				await refreshSync();
			}
		});
	}

	async function fillBasket() {
		try {
			fill = await send<BasketFill>({ action: 'fill', items: reviewedItems(items, deselected, packCounts) });
		} catch (error) {
			showFailure('Couldn’t fill the basket', error);
			// The list changed, so show the new amounts.
			if (error instanceof ApiError && error.status === 409) await refresh();
		}
	}

	async function backToReview() {
		fill = null;
		await tick();
		document.querySelector<HTMLElement>(`#${CSS.escape(id)}-fill`)?.focus();
	}

	function proposalButton(key: string) {
		return document.querySelector<HTMLElement>(`[data-proposal-key="${CSS.escape(key)}"]`);
	}

	function chooseButton(key: string) {
		return document.querySelector<HTMLElement>(`[data-choose-key="${CSS.escape(key)}"]`);
	}
</script>

<PageHeader title={`Fill basket at ${supermarket.name}`} {description} />

{#if items.length === 0}
	<EmptyState
		icon="shopping"
		title="Nothing is left to buy"
		description="Each item on the shopping list is checked off or already at home."
	>
		<Button>
			{#snippet render({ props })}<a {...props} href="/shopping">Open the shopping list</a>{/snippet}
		</Button>
	</EmptyState>
{:else if fill}
	<BasketLinks links={fill.links} supermarket={supermarket.name} onBack={backToReview} />
{:else}
	{#if review.proposalProblem}
		<div class="notice">
			<Notice
				role="status"
				title="Sous cannot propose products now"
				messages={[review.proposalProblem, 'You can paste the address of each product instead.']}
			/>
		</div>
	{/if}
	<ul aria-label="Items left to buy">
		{#each items as item (item.key)}
			<ReviewItem
				{item}
				selected={isSelected(item)}
				packCount={packCountOf(item, packCounts)}
				supermarket={supermarket.name}
				onToggle={() => {
					toggle(item);
				}}
				onPackCount={(count: number) => {
					packCounts.set(item.key, count);
				}}
				onChoose={() => {
					startChoose(item);
				}}
				onAccept={(product: Product) => acceptProposal(item, product)}
				onNeverHere={() => setNeverHere(item)}
			/>
		{/each}
	</ul>
	<div class="fill">
		<Button
			id={`${id}-fill`}
			data-variant="solid"
			disabled={problem !== null}
			focusableWhenDisabled
			aria-describedby={problem ? `${id}-problem` : undefined}
			data-agent-confirm={`Fills the basket at ${supermarket.name}`}
			onclick={fillBasket}
		>
			Fill basket
		</Button>
		{#if problem}
			<p id={`${id}-problem`} class="problem"><AgentText>{problem}</AgentText></p>
		{/if}
	</div>
{/if}

{#if choosing}
	{@const { key, name } = choosing}
	<ProductDialog
		bind:open={isChooseOpen}
		item={name}
		supermarket={supermarket.name}
		onSearch={(words: string) => search(key, words)}
		onAccept={async (product: Product) => {
			await showReview(key, await accept(key, product));
		}}
		onChoose={(address: string) => chooseProduct(key, address)}
		finalFocus={() => chooseButton(key)}
	/>
{/if}

<style>
	ul {
		max-width: 48rem;
		margin: 0;
		padding: 1rem 1.25rem;
		border-radius: var(--sous-radius-panel);
		background: var(--sous-surface);
		list-style: none;
	}

	.notice {
		max-width: 48rem;
		margin-bottom: 1rem;
	}

	.fill {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		margin-top: 1rem;
	}

	.problem {
		margin: 0;
		color: var(--ui-muted-foreground);
	}
</style>
