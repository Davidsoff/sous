<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import AgentText from '#lib/components/AgentText.svelte';
	import BasketQuestion from '#lib/components/BasketQuestion.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { BasketReview } from '#lib/cooklang/supermarket.ts';
	import { countProducts } from '#lib/ui/basket.ts';
	import { takeFocus } from '#lib/ui/focus.ts';
	import { nextPart, openedItems, openedParts, type OpenFill } from '#lib/ui/open-fill.ts';

	interface Props {
		fill: OpenFill;
		supermarket: BasketReview['supermarket'];
		onOpen: (part: number) => void;
		onBack: () => Promise<void>;
		onAnswered: () => Promise<void>;
	}

	let { fill, supermarket, onOpen, onBack, onAnswered }: Props = $props();

	const { links, opened } = $derived(fill);
	const parts = $derived(links.map((link, index) => ({ ...link, part: index + 1 })));
	const next = $derived(nextPart(fill));
	const status = $derived.by(() => {
		if (next === null) return links.length === 1 ? 'You opened the link.' : `You opened all ${String(links.length)} parts.`;
		if (links.length === 1) return `Open the link to put the products in your basket at ${supermarket.name}.`;
		return `Next: part ${String(next)} of ${String(links.length)}. Each part puts its products in your basket.`;
	});

	// The products of the opened parts can be in the basket, so the user answers the question before the links go away.
	let isAsking = $state(false);

	async function goBack() {
		if (opened.length === 0) await onBack();
		else isAsking = true;
	}
</script>

<!-- The "Fill basket" button is gone, so the focus moves here. This also scrolls to the links after a long review. -->
<section aria-label="Links to your basket" tabindex="-1" {@attach takeFocus}>
	<p role="status"><AgentText>{status}</AgentText></p>
	<ol>
		{#each parts as { url, productIds, part } (part)}
			<li>
				<Button
					data-variant={part === next ? 'solid' : undefined}
					data-agent-confirm={`Puts ${countProducts(productIds.length)} in the basket at ${supermarket.name}`}
					onclick={() => {
						onOpen(part);
					}}
				>
					{#snippet render({ props })}
						<a {...props} href={url} target="_blank" rel="external noreferrer">
							{links.length === 1 ? `Open ${supermarket.name}` : `Open part ${String(part)} of ${String(links.length)}`}
						</a>
					{/snippet}
				</Button>
				<span class="count">{countProducts(productIds.length)}</span>
				{#if opened.includes(part)}
					<span class="opened"><Icon name="check" />Opened</span>
				{/if}
			</li>
		{/each}
	</ol>
	{#if next === null}
		<BasketQuestion {supermarket} items={openedItems(fill)} {onAnswered} />
	{:else if isAsking}
		<!-- The "Back to the review" button is gone. -->
		<div tabindex="-1" {@attach takeFocus}>
			<BasketQuestion {supermarket} items={openedItems(fill)} products={`the products of ${openedParts(fill)}`} {onAnswered} />
		</div>
	{:else}
		<Button onclick={goBack}>Back to the review</Button>
	{/if}
</section>

<style>
	section {
		display: grid;
		justify-items: start;
		gap: 1rem;
		max-width: 48rem;
		padding: 1rem 1.25rem;
		border-radius: var(--sous-radius-panel);
		background: var(--sous-surface);
	}

	p,
	ol {
		margin: 0;
	}

	ol {
		display: grid;
		gap: 0.75rem;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
	}

	.count {
		color: var(--ui-muted-foreground);
	}

	.opened {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		color: var(--sous-success);
	}
</style>
