<script lang="ts">
	import {
		NumberInput,
		NumberInputControl,
		NumberInputDecrement,
		NumberInputGroup,
		NumberInputIncrement
	} from '@ui-sdk/svelte/number-input';
	import { MAX_PACK_COUNT, MIN_PACK_COUNT } from '#lib/cooklang/pack-count.ts';

	interface Props {
		label: string;
		packCount: number;
		onChange: (count: number) => void;
	}

	let { label, packCount, onChange }: Props = $props();

	let value = $derived<number | null>(packCount);

	// An empty field goes back to the smallest count.
	function commit(next: number | null) {
		const count = next ?? MIN_PACK_COUNT;
		value = count;
		onChange(count);
	}
</script>

<NumberInput bind:value min={MIN_PACK_COUNT} max={MAX_PACK_COUNT} onValueCommit={commit}>
	<NumberInputGroup class="pack-count">
		<NumberInputDecrement aria-label="Fewer packs" />
		<NumberInputControl aria-label={label} />
		<NumberInputIncrement aria-label="More packs" />
	</NumberInputGroup>
</NumberInput>

<style>
	:global(.pack-count) {
		max-width: 7rem;
	}
</style>
