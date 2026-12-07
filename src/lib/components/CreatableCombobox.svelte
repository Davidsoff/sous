<script lang="ts">
	import {
		Combobox,
		ComboboxContent,
		ComboboxEmpty,
		ComboboxInput,
		ComboboxItem,
		ComboboxLabel,
		ComboboxList
	} from '@ui-sdk/svelte/combobox';

	interface Props {
		label: string;
		placeholder: string;
		noun: string;
		options: string[];
		value: string | null;
		query: string;
		maxlength?: number | undefined;
	}

	let { label, placeholder, noun, options, value = $bindable(), query = $bindable(), maxlength }: Props = $props();
</script>

<div class="field">
	<Combobox allowCustomValue bind:value bind:query>
		<ComboboxLabel>{label}</ComboboxLabel>
		<ComboboxInput {placeholder} {maxlength} />
		<ComboboxContent>
			<ComboboxEmpty>
				{#snippet children(state)}
					{#if state.empty}New {noun} “{state.query}”{/if}
				{/snippet}
			</ComboboxEmpty>
			<ComboboxList>
				{#each options as option (option)}
					<ComboboxItem value={option}>{option}</ComboboxItem>
				{/each}
			</ComboboxList>
		</ComboboxContent>
	</Combobox>
</div>

<style>
	.field {
		display: grid;
		gap: 0.375rem;
	}
</style>
