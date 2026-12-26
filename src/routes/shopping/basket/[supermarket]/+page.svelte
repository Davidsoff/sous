<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { onMount, tick } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import AgentText from '#lib/components/AgentText.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import type * as Supermarket from '#lib/cooklang/supermarket.ts';
	import { api } from '#lib/ui/api.ts';
	import { packsByItem, proposalProblems, reviewedItems, reviewProblem } from '#lib/ui/basket.ts';
	import { takeFocus } from '#lib/ui/focus.ts';
	import { refreshSync } from '#lib/ui/kit.ts';
	import { mutate, refreshOnStatus } from '#lib/ui/mutate.ts';
	import { createOnline } from '#lib/ui/online.svelte.ts';
	import type { PageProps } from './$types';
	import BasketLinks from './BasketLinks.svelte';
	import { FillFlow } from './fill-flow.svelte.ts';
	import ProductDialog from './ProductDialog.svelte';
	import { ProposalSearch } from './proposal-search.svelte.ts';
	import ReviewItem from './ReviewItem.svelte';

	let { data }: PageProps = $props();

	// The review from a POST stays until the next full refresh: refreshSync() keeps data.review.
	const serverReview = $derived(data.review);
	let review = $derived(serverReview);
	const { supermarket } = $derived(review);
	const online = createOnline();
	const id = $props.id();

	// The items that the user selected or deselected. Each other item starts selected, unless it is marked as never here.
	const choices = new SvelteMap<string, boolean>();
	const isSelected = (item: Supermarket.ReviewItem) => choices.get(item.key) ?? !item.neverHere;
	const isUndecided = (item: Supermarket.ReviewItem) => item.product === null && (!item.neverHere || isSelected(item));
	const packCounts = new SvelteMap<string, number>();

	const noProposals = $derived(proposalProblems(review));
	const proposalSearch = new ProposalSearch({
		items: () => review.items,
		isOnline: () => online.current,
		hasReason: () => noProposals.length > 0,
		isSelected,
		search,
		supermarket: () => supermarket.name
	});
	const items = $derived(review.items.map((item) => ({ ...item, proposals: proposalSearch.proposalsOf(item) })));

	const selected = $derived(items.filter((item) => isSelected(item)));
	const packs = $derived(packsByItem(selected, packCounts));
	const flow = new FillFlow({
		review: () => review,
		send: (reviewed) => send({ action: 'fill', items: reviewed }),
		onReview: async () => {
			await tick();
			// The button of the links page, or of a list that is now empty, is gone.
			if (document.activeElement === document.body) mainButton()?.focus();
		}
	});
	const description = $derived(
		!flow.fill && items.length > 0 ? `${String(selected.length)} of ${String(items.length)} items selected` : undefined
	);
	const problem = $derived(flow.isSending ? 'The fill is in progress. It can take a minute.' : reviewProblem(online.current, selected));

	// The item of the product dialog, and its place in the review.
	let choosing = $state.raw<{ item: Supermarket.ReviewItem; place: number } | null>(null);
	let isChooseOpen = $state(false);
	let isNewItemDone = false;

	onMount(() => {
		flow.restore();
	});

	function send<T>(json: object): Promise<T> {
		return api<T>(`/api/supermarkets/${supermarket.id}`, { json });
	}

	async function search(key: string, words?: string) {
		// The review then says if Sous must wait or connect again, or no longer has the item.
		const { products } = await refreshOnStatus([404, 409, 503], () => send<Supermarket.ProductSearch>({ action: 'search', key, words }));
		return products;
	}

	function searchAgain() {
		// The button goes away, so the focus goes to the first item without proposals.
		const item = proposalSearch.startAgain();
		if (item) chooseButton(item.key)?.focus();
	}

	async function showReview(next: Supermarket.BasketReview) {
		review = next;
		await refreshSync();
	}

	function accept(key: string, product: Supermarket.Product) {
		return send<Supermarket.BasketReview>({ action: 'accept', key, productId: product.id });
	}

	async function acceptProposal(item: Supermarket.ReviewItem, product: Supermarket.Product) {
		const place = items.indexOf(item);
		await mutate(() => accept(item.key, product), {
			failure: `Couldn’t match ${item.name}`,
			after: async (next) => {
				await showReview(next);
				await tick();
				(nextNewButton(place) ?? chooseButton(item.key))?.focus();
			}
		});
	}

	function startChoose(item: Supermarket.ReviewItem) {
		choosing = { item, place: items.indexOf(item) };
		isNewItemDone = false;
		isChooseOpen = true;
	}

	// No toast on failure: ProductDialog shows the error.
	async function finishChoose(item: Supermarket.ReviewItem, request: Promise<Supermarket.BasketReview>) {
		await showReview(await request);
		isNewItemDone = item.product === null;
	}

	async function setNeverHere(item: Supermarket.ReviewItem) {
		const { key, name, neverHere } = item;
		const place = items.indexOf(item);
		await mutate(() => send<Supermarket.BasketReview>({ action: 'set-never-here', key, neverHere: !neverHere }), {
			failure: `Couldn’t change ${name}`,
			after: async (next) => {
				review = next;
				choices.delete(key);
				await tick();
				const nextButton = !neverHere && item.product === null ? nextNewButton(place) : null;
				// An item that moves loses the focus.
				if (nextButton) nextButton.focus();
				else if (document.activeElement === document.body) actionsButton(key)?.focus();
				await refreshSync();
			}
		});
	}

	// A new item goes away from its place when the user decides. The focus then goes to the next one,
	// which takes its place, so that the page does not scroll away.
	function nextNewButton(place: number) {
		const next = items.slice(place).find((item) => isUndecided(item)) ?? items.findLast((item) => isUndecided(item));
		return next ? (proposalButton(next.key) ?? chooseButton(next.key)) : null;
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

	function actionsButton(key: string) {
		return document.querySelector<HTMLElement>(`[data-actions-key="${CSS.escape(key)}"]`);
	}
</script>

<PageHeader title={`Fill basket at ${supermarket.name}`} {description} />

<!-- The browser can restore a scroll position below a message, so each message takes the focus. -->
{#if flow.damaged}
	<div class="notice" tabindex="-1" {@attach takeFocus}>
		<Notice role="alert" {...flow.damaged} forAgents />
	</div>
{/if}
{#if flow.result}
	<div class="notice" tabindex="-1" {@attach takeFocus}>
		<Notice role="alert" {...flow.result} forAgents />
	</div>
{/if}

{#if flow.fill}
	{@const current = flow.fill}
	<BasketLinks
		fill={current}
		{supermarket}
		onOpen={(part: number) => {
			flow.openPart(current, part);
		}}
		onBack={() => flow.end()}
		onAnswered={() => flow.finish()}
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
	{:else if proposalSearch.problem}
		<div class="notice">
			<Notice role="status" title="Sous stopped the search for products" messages={[proposalSearch.problem]} />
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
				isSearching={proposalSearch.isWaiting(item)}
				onToggle={() => {
					choices.set(item.key, !isSelected(item));
				}}
				onPackCount={(packsId: string, count: number) => {
					packCounts.set(packsId, count);
				}}
				onChoose={() => {
					startChoose(item);
				}}
				onAccept={(product: Supermarket.Product) => acceptProposal(item, product)}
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
			onclick={() => flow.start(reviewedItems(items, packs), selected)}
		>
			Fill basket
		</Button>
		{#if problem}
			<p id={`${id}-problem`} class="problem"><AgentText>{problem}</AgentText></p>
		{/if}
	</div>
{/if}

{#if choosing}
	{@const { item, place } = choosing}
	<ProductDialog
		bind:open={isChooseOpen}
		item={item.name}
		supermarket={supermarket.name}
		onSearch={(words: string) => search(item.key, words)}
		onAccept={(product: Supermarket.Product) => finishChoose(item, accept(item.key, product))}
		onChoose={review.takesAddress ? (address: string) => finishChoose(item, send({ action: 'match', key: item.key, address })) : undefined}
		finalFocus={() => (isNewItemDone ? nextNewButton(place) : null) ?? chooseButton(item.key)}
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
