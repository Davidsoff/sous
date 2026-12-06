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
		disabled?: boolean;
		placeholder?: string;
		onCommit?: (value: number | null) => void;
		class?: string;
	}

	let { value = $bindable(), label, disabled = false, placeholder, onCommit, class: className }: Props = $props();
</script>

<NumberInput bind:value min={1} max={100} {disabled} onValueCommit={(next) => onCommit?.(next)}>
	<NumberInputGroup class={className}>
		<NumberInputDecrement aria-label="Fewer servings" data-print-hide />
		<NumberInputControl aria-label={label} {placeholder} />
		<NumberInputIncrement aria-label="More servings" data-print-hide />
	</NumberInputGroup>
</NumberInput>
