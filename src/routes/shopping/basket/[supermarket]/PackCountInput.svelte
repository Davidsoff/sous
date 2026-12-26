<script lang="ts">
	import {
		NumberInput,
		NumberInputControl,
		NumberInputDecrement,
		NumberInputGroup,
		NumberInputIncrement
	} from '@ui-sdk/svelte/number-input';
	import WarningText from '#lib/components/WarningText.svelte';
	import { MAX_PACK_COUNT, MIN_PACK_COUNT } from '#lib/cooklang/pack-count.ts';
	import type { ProductPacks } from '#lib/ui/basket.ts';

	interface Props {
		item: string;
		packs: ProductPacks;
		onChange: (packsId: string, count: number) => void;
	}

	let { item, packs, onChange }: Props = $props();

	const id = $props.id();
	// Items with the same product share one count, so only the first of them has the field.
	const first = $derived(packs.items[0]);
	const others = $derived(packs.items.slice(1));
	let value = $derived<number | null>(packs.count);

	// An empty field goes back to the smallest count.
	function commit(next: number | null) {
		const count = next ?? MIN_PACK_COUNT;
		value = count;
		onChange(packs.id, count);
	}
</script>

{#if item === first}
	<NumberInput bind:value min={MIN_PACK_COUNT} max={MAX_PACK_COUNT} onValueCommit={commit}>
		<NumberInputGroup class="pack-count">
			<NumberInputDecrement aria-label="Fewer packs" />
			<NumberInputControl aria-label={`Packs for ${item}`} aria-describedby={packs.needsCheck ? `${id}-check` : undefined} />
			<NumberInputIncrement aria-label="More packs" />
		</NumberInputGroup>
	</NumberInput>
	{#if packs.needsCheck}
		<span id={`${id}-check`}><WarningText text="Check the pack count" /></span>
	{/if}
	{#if others.length > 0}
		<p class="shared">Also for {others.join(', ')}</p>
	{/if}
{:else}
	<p class="shared">Included in the packs for {first}</p>
{/if}

<style>
	:global(.pack-count) {
		max-width: 7rem;
	}

	.shared {
		margin: 0;
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
		overflow-wrap: anywhere;
	}
</style>
