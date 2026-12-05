<script lang="ts">
	import { Field, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from '@ui-sdk/svelte/select';
	import { CUSTOM_LABEL } from '../ui/plan';

	interface Props {
		labels: string[];
		choice: string;
		custom: string;
	}

	let { labels, choice = $bindable(), custom = $bindable() }: Props = $props();

	const items = $derived([...labels.map((label) => ({ value: label, label })), { value: CUSTOM_LABEL, label: 'Something else…' }]);
</script>

<Field>
	<FieldLabel>Meal</FieldLabel>
	<Select {items} bind:value={() => choice, (next) => (choice = next ?? choice)}>
		<SelectTrigger>
			<SelectValue />
		</SelectTrigger>
		<SelectContent>
			{#each items as item (item.value)}
				<SelectItem value={item.value}>
					{item.label}
					<SelectItemIndicator />
				</SelectItem>
			{/each}
		</SelectContent>
	</Select>
</Field>
{#if choice === CUSTOM_LABEL}
	<Field>
		<FieldLabel>Meal name</FieldLabel>
		<Input bind:value={custom} placeholder="Brunch, picnic, party…" maxlength={100} />
	</Field>
{/if}
