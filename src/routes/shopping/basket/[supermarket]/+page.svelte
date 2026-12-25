<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { toast } from '@ui-sdk/svelte/toast';
	import { onMount, tick, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import AgentText from '#lib/components/AgentText.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import {
		MAX_PROPOSALS,
		type BasketFill,
		type BasketReview,
		type DirectFill,
		type Product,
		type ProductSearch,
		type ReviewedItem,
		type ReviewItem as Item
	} from '#lib/cooklang/supermarket.ts';
	import { api, ApiError, errorMessage } from '#lib/ui/api.ts';
	import { inBackground, showFailure } from '#lib/ui/background.ts';
	import { countProducts, directFillProblems, packsByItem, proposalProblems, reviewedItems, reviewProblem } from '#lib/ui/basket.ts';
	import { refresh, refreshSync } from '#lib/ui/kit.ts';
	import { mutate, refreshOnStatus } from '#lib/ui/mutate.ts';
	import { createOnline } from '#lib/ui/online.svelte.ts';
	import { didKeepFill, forgetFill, openFill, readFill, type OpenFill } from '#lib/ui/open-fill.ts';
	import type { PageProps } from './$types';
	import BasketLinks from './BasketLinks.svelte';
	import ProductDialog from './ProductDialog.svelte';
	import ReviewItem from './ReviewItem.svelte';

	let { data }: PageProps = $props();

	// The review from a POST stays until the next full refresh: refreshSync() keeps data.review.
	const serverReview = $derived(data.review);
	let review = $derived(serverReview);
	const { supermarket } = $derived(review);
	// The proposals that this page searched, by the key of the item. The review has none if Sous must ask the supermarket for them.
	const found = new SvelteMap<string, Product[]>();
	const items = $derived(review.items.map((item) => ({ ...item, proposals: item.proposals ?? found.get(item.key) ?? null })));
	// The items that the user selected or deselected. Each other item starts selected, unless it is marked as never here.
	const choices = new SvelteMap<string, boolean>();
	const isSelected = (item: Item) => choices.get(item.key) ?? !item.neverHere;
	const packCounts = new SvelteMap<string, number>();
	let fill = $state.raw<OpenFill | null>(null);
	let choosing = $state.raw<Item | null>(null);
	let isChooseOpen = $state(false);
	const storage = () => localStorage;
	const online = createOnline();
	const id = $props.id();

	const selected = $derived(items.filter((item) => isSelected(item)));
	const packs = $derived(packsByItem(selected, packCounts));
	const description = $derived(
		!fill && items.length > 0 ? `${String(selected.length)} of ${String(items.length)} items selected` : undefined
	);
	let isFilling = $state(false);
	// Why the last fill did not put each product in the basket.
	let fillResult = $state.raw<{ title: string; messages: string[] } | null>(null);
	const problem = $derived(isFilling ? 'The fill is in progress. It can take a minute.' : reviewProblem(online.current, selected));

	const noProposals = $derived(proposalProblems(review));
	let searchProblem = $state('');
	let isSearching = $state(false);
	const canSearch = $derived(noProposals.length === 0 && !searchProblem && online.current);
	const shouldSearch = (item: Item) => canSearch && item.product === null && item.proposals === null && isSelected(item);
	const nextSearch = $derived(isSearching ? undefined : items.find((item) => shouldSearch(item)));

	// One search at a time, after the review shows.
	$effect(() => {
		if (!nextSearch) return;
		const item = nextSearch;
		untrack(() => {
			inBackground(searchProposals(item), `Couldn’t search ${supermarket.name}`);
		});
	});

	async function searchProposals({ key, name }: Item) {
		isSearching = true;
		try {
			const products = await search(key, name);
			found.set(key, products.slice(0, MAX_PROPOSALS));
		} catch (error) {
			// The review can now have the reason itself.
			if (noProposals.length === 0) searchProblem = errorMessage(error);
		}
		isSearching = false;
	}

	function searchAgain() {
		searchProblem = '';
		// The button goes away, so the focus goes to the first item without proposals.
		const item = items.find((each) => shouldSearch(each));
		if (item) chooseButton(item.key)?.focus();
	}

	// The phone can close the page while the supermarket is open.
	onMount(() => {
		fill = readFill(storage, supermarket.id);
	});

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
		await showReview(await send<BasketReview>({ action: 'match', key, address }));
	}

	function accept(key: string, product: Product) {
		return send<BasketReview>({ action: 'accept', key, productId: product.id });
	}

	async function search(key: string, words: string) {
		// The review then says if Sous must wait or connect again, or no longer has the item.
		const { products } = await refreshOnStatus([404, 409, 503], () => send<ProductSearch>({ action: 'search', key, words }));
		return products;
	}

	async function showReview(next: BasketReview) {
		review = next;
		await refreshSync();
	}

	// The matched item moves down, so the focus goes to the new item that takes its place.
	async function acceptProposal(item: Item, product: Product) {
		const place = items.indexOf(item);
		await mutate(() => accept(item.key, product), {
			failure: `Couldn’t match ${item.name}`,
			after: async (next) => {
				await showReview(next);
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
		fillResult = null;
		isFilling = true;
		try {
			await sendFill(reviewedItems(items, packs), selected);
		} finally {
			isFilling = false;
		}
	}

	async function sendFill(reviewed: ReviewedItem[], sent: Item[]) {
		let result: BasketFill | DirectFill;
		try {
			result = await send({ action: 'fill', items: reviewed });
		} catch (error) {
			await showFillFailure(error);
			return;
		}
		if ('links' in result) fill = openFill(result.links, reviewed);
		else await showDirectFill(result, sent);
	}

	async function showDirectFill(result: DirectFill, sent: Item[]) {
		if (result.problems.length === 0) {
			toast.success(`Sous put ${countProducts(result.addedCount)} in the basket at ${supermarket.name}`);
		} else {
			fillResult = { title: `Not every product is in the basket at ${supermarket.name}`, messages: directFillProblems(result, sent) };
		}
		await refresh();
		await tick();
		// Without items, the button is gone.
		if (document.activeElement === document.body) mainButton()?.focus();
	}

	async function showFillFailure(error: unknown) {
		const isRefused = error instanceof ApiError && error.status >= 400 && error.status < 500;
		// With web links, Sous sends nothing itself. Without them, the fill can go on after the connection stopped.
		if (!isRefused && !review.takesAddress) {
			fillResult = {
				title: 'Sous gave no result for this fill',
				messages: [
					errorMessage(error),
					`Some products can be in the basket at ${supermarket.name}. Check the basket before you fill it again.`
				]
			};
			return;
		}
		showFailure('Couldn’t fill the basket', error);
		// The list changed, so show the new amounts.
		if (error instanceof ApiError && error.status === 409) await refresh();
	}

	// The message can be far above the "Fill basket" button.
	function takeFocus(element: HTMLElement) {
		element.focus();
	}

	function openPart(current: OpenFill, part: number) {
		fill = { ...current, opened: [...current.opened, part] };
		if (!didKeepFill(storage, supermarket.id, fill)) {
			toast.error('This browser won’t keep this fill. Come back to this page before you close it.');
		}
	}

	async function backToReview() {
		forgetFill(storage, supermarket.id);
		fill = null;
		await tick();
		mainButton()?.focus();
	}

	async function finishFill() {
		await refresh();
		await backToReview();
	}

	function mainButton() {
		return document.querySelector<HTMLElement>(`#${CSS.escape(id)}-main`);
	}

	function proposalButton(key: string) {
		return document.querySelector<HTMLElement>(`[data-proposal-key="${CSS.escape(key)}"]`);
	}

	function chooseButton(key: string) {
		return document.querySelector<HTMLElement>(`[data-choose-key="${CSS.escape(key)}"]`);
	}
</script>

<PageHeader title={`Fill basket at ${supermarket.name}`} {description} />

{#if fillResult}
	<div class="notice" tabindex="-1" {@attach takeFocus}>
		<Notice role="alert" {...fillResult} forAgents />
	</div>
{/if}

{#if fill}
	{@const current = fill}
	<BasketLinks
		fill={current}
		{supermarket}
		onOpen={(part: number) => {
			openPart(current, part);
		}}
		onBack={backToReview}
		onAnswered={finishFill}
	/>
{:else if items.length === 0}
	<EmptyState
		icon="shopping"
		title="Nothing is left to buy"
		description="Each item on the shopping list is checked off, in a basket or already at home."
	>
		<Button id={`${id}-main`}>
			{#snippet render({ props })}<a {...props} href="/shopping">Open the shopping list</a>{/snippet}
		</Button>
	</EmptyState>
{:else}
	{#if noProposals.length > 0}
		<div class="notice">
			<Notice role="status" title="Sous cannot propose products now" messages={noProposals} />
		</div>
	{:else if searchProblem}
		<div class="notice">
			<Notice role="status" title="Sous stopped the search for products" messages={[searchProblem]} />
			<Button data-size="sm" onclick={searchAgain}>Search again</Button>
		</div>
	{/if}
	<ul aria-label="Items left to buy">
		{#each items as item (item.key)}
			<ReviewItem
				{item}
				selected={isSelected(item)}
				packs={packs.get(item.key)}
				supermarket={supermarket.name}
				isSearching={shouldSearch(item)}
				onToggle={() => {
					toggle(item);
				}}
				onPackCount={(packsId: string, count: number) => {
					packCounts.set(packsId, count);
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
			id={`${id}-main`}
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
			await showReview(await accept(key, product));
		}}
		onChoose={review.takesAddress ? (address: string) => chooseProduct(key, address) : undefined}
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
		display: grid;
		justify-items: start;
		gap: 0.75rem;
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
