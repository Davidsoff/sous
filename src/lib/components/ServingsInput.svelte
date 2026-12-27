<script lang="ts">
	import {
		NumberInput,
		NumberInputControl,
		NumberInputDecrement,
		NumberInputGroup,
		NumberInputIncrement
	} from '@ui-sdk/svelte/number-input';

	interface Props {
		value: number | null;
		label?: string;
		noun?: 'servings' | 'times';
		disabled?: boolean;
		placeholder?: string;
		onCommit?: (value: number | null) => void;
		class?: string;
	}

	let { value = $bindable(), label, noun = 'servings', disabled = false, placeholder, onCommit, class: className }: Props = $props();
</script>

<NumberInput bind:value min={1} max={100} {disabled} onValueCommit={(next) => onCommit?.(next)}>
	<NumberInputGroup class={className}>
		<NumberInputDecrement aria-label="Fewer {noun}" data-print-hide />
		<NumberInputControl aria-label={label} {placeholder} />
		<NumberInputIncrement aria-label="More {noun}" data-print-hide />
	</NumberInputGroup>
</NumberInput>
