<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { SvelteSet } from 'svelte/reactivity';
	import AgentText from '#lib/components/AgentText.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { BasketLink } from '#lib/cooklang/supermarket.ts';

	interface Props {
		links: BasketLink[];
		supermarket: string;
		onBack: () => Promise<void>;
	}

	let { links, supermarket, onBack }: Props = $props();

	const parts = $derived(links.map((link, index) => ({ ...link, part: index + 1 })));
	const opened = new SvelteSet<number>();
	const next = $derived(parts.find(({ part }) => !opened.has(part))?.part);
	const status = $derived.by(() => {
		if (next === undefined) return links.length === 1 ? 'You opened the link.' : `You opened all ${String(links.length)} parts.`;
		if (links.length === 1) return `Open the link to put the products in your basket at ${supermarket}.`;
		return `Next: part ${String(next)} of ${String(links.length)}. Each part puts its products in your basket.`;
	});

	// The "Fill basket" button is gone, so the focus moves here. This also scrolls to the links after a long review.
	function takeFocus(element: HTMLElement) {
		element.focus();
	}

	function products(count: number): string {
		return `${String(count)} ${count === 1 ? 'product' : 'products'}`;
	}
</script>

<section aria-label="Links to your basket" tabindex="-1" {@attach takeFocus}>
	<p role="status"><AgentText>{status}</AgentText></p>
	<ol>
		{#each parts as { url, productCount, part } (part)}
			<li>
				<Button
					data-variant={part === next ? 'solid' : undefined}
					data-agent-confirm={`Puts ${products(productCount)} in the basket at ${supermarket}`}
					onclick={() => {
						opened.add(part);
					}}
				>
					{#snippet render({ props })}
						<a {...props} href={url} target="_blank" rel="external noreferrer">
							{links.length === 1 ? `Open ${supermarket}` : `Open part ${String(part)} of ${String(links.length)}`}
						</a>
					{/snippet}
				</Button>
				<span class="count">{products(productCount)}</span>
				{#if opened.has(part)}
					<span class="opened"><Icon name="check" />Opened</span>
				{/if}
			</li>
		{/each}
	</ol>
	<Button onclick={onBack}>Back to the review</Button>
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
