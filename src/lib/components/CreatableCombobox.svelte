<script lang="ts">
	import {
		Combobox,
		ComboboxContent,
		ComboboxCreate,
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

	let open = $state(false);

	function create(typed: string) {
		value = typed;
		open = false;
	}
</script>

<div class="field">
	<Combobox allowCustomValue bind:value bind:query bind:open>
		<ComboboxLabel>{label}</ComboboxLabel>
		<ComboboxInput {placeholder} {maxlength} />
		<ComboboxContent>
			<ComboboxList>
				{#each options as option (option)}
					<ComboboxItem value={option}>{option}</ComboboxItem>
				{/each}
				<ComboboxCreate onCreate={create}>
					{#snippet children(state)}
						New {noun} “{state.query}”
					{/snippet}
				</ComboboxCreate>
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
