<script lang="ts">
	import { Field, FieldError, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from '@ui-sdk/svelte/select';
	import { MAX_MEAL_LABEL, mealLabelProblem } from '../cooklang/menu';
	import { CUSTOM_LABEL } from '../ui/plan';

	interface Props {
		labels: string[];
		choice: string;
		custom: string;
	}

	let { labels, choice = $bindable(), custom = $bindable() }: Props = $props();

	function choose(next: string | null) {
		/* v8 ignore next -- the select has no clear button, so it selects nothing only when code tells it to */
		choice = next ?? choice;
	}

	const items = $derived([...labels.map((label) => ({ value: label, label })), { value: CUSTOM_LABEL, label: 'Something else…' }]);
</script>

<Field>
	<FieldLabel>Meal</FieldLabel>
	<Select {items} bind:value={() => choice, choose}>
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
	{@const problem = mealLabelProblem(custom)}
	<Field {...problem ? { invalid: true } : {}}>
		<FieldLabel>Meal name</FieldLabel>
		<Input bind:value={custom} placeholder="Brunch, picnic, party…" maxlength={MAX_MEAL_LABEL} />
		<FieldError>{problem}</FieldError>
	</Field>
{/if}
