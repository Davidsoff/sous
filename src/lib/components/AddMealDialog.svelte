<script lang="ts">
	import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, ComboboxTrigger } from '@ui-sdk/svelte/combobox';
	import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@ui-sdk/svelte/dialog';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from '@ui-sdk/svelte/number-input';
	import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/svelte/segmented-control';
	import { toast } from '@ui-sdk/svelte/toast';
	import Icon from './Icon.svelte';
	import MealLabelField from './MealLabelField.svelte';
	import { api } from '../ui/api';
	import { refresh } from '../ui/kit';
	import { isDinner } from '../cooklang/dinner';
	import { mealLabelProblem } from '../cooklang/menu';
	import { addMealBody, chosenLabel, recipeOptions, servingsLabel, shortDate, type PlanRecipe } from '../ui/plan';

	interface Props {
		date: string;
		dayName: string;
		dinnerServings?: number | null;
		recipes: PlanRecipe[];
		labels: string[];
	}

	let { date, dayName, dinnerServings = null, recipes, labels }: Props = $props();

	const options = $derived(recipeOptions(recipes));
	const byPath = $derived(new Map(recipes.map((recipe) => [recipe.path, recipe])));

	let kind = $state<'recipe' | 'item'>('recipe');
	let recipe = $state<string | null>(null);
	let name = $state('');
	let servings = $state<number | null>(null);
	let choice = $state('Dinner');
	let custom = $state('');
	let error = $state('');

	type Option = ReturnType<typeof recipeOptions>[number];
	const optionOf = (item: unknown) => item as Option;

	const chosen = $derived(recipe ? (byPath.get(recipe) ?? null) : null);
	// The day's dinner servings win over the recipe's, like the server does.
	const fixed = $derived(isDinner(chosenLabel(choice, custom)) ? dinnerServings : null);

	function reset(open: boolean) {
		if (!open) return;
		kind = recipes.length ? 'recipe' : 'item';
		recipe = null;
		name = '';
		servings = null;
		choice = 'Dinner';
		custom = '';
		error = '';
	}

	function chooseRecipe(next: string | null) {
		recipe = next;
		servings = next ? (byPath.get(next)?.servings ?? null) : null;
		error = '';
	}

	async function add() {
		error = '';
		if (kind === 'recipe' && !recipe) error = 'Choose a recipe to add.';
		else if (kind === 'item' && !name.trim()) error = 'Write what to add, like Leftovers.';
		else error = mealLabelProblem(chosenLabel(choice, custom)) ?? '';
		if (error) throw new Error(error);
		const body = addMealBody({ date, label: chosenLabel(choice, custom), recipe: kind === 'recipe' ? recipe : null, name, servings: chosen?.servings ? (fixed ?? servings) : null });
		try {
			await api('/api/plan', { json: body });
		} catch (failure) {
			error = failure instanceof Error ? failure.message : String(failure);
			throw failure;
		}
		const what = kind === 'recipe' ? (chosen?.title ?? 'The recipe') : name.trim();
		toast.success(`Planned ${what} on ${dayName}`);
		await refresh();
	}
</script>

<Dialog onOpenChange={reset}>
	<DialogTrigger data-print-hide class="add-meal">
		<Icon name="plus" />
		<span>Add meal <span class="visually-hidden">on {dayName}</span></span>
	</DialogTrigger>
	<DialogBackdrop />
	<DialogContent class="add-meal-dialog">
		<div class="heading">
			<DialogTitle>Add a meal on {dayName}</DialogTitle>
			<DialogDescription>{dayName} {shortDate(date)}</DialogDescription>
		</div>

		<Field>
			<FieldLabel>What to add</FieldLabel>
			<SegmentedControl bind:value={() => kind, (next) => (kind = next === 'item' ? 'item' : 'recipe')}>
				<SegmentedControlIndicator />
				<SegmentedControlItem value="recipe" disabled={recipes.length === 0}>A recipe</SegmentedControlItem>
				<SegmentedControlItem value="item">Something else</SegmentedControlItem>
			</SegmentedControl>
		</Field>

		{#if kind === 'recipe'}
			<Field>
				<FieldLabel>Recipe</FieldLabel>
				<Combobox items={options} bind:value={() => recipe, chooseRecipe}>
					<div class="combo">
						<ComboboxInput placeholder="Search by title, tag or ingredient" />
						<ComboboxTrigger aria-label="Show recipes" />
					</div>
					<ComboboxContent class="recipe-list">
						<ComboboxEmpty>No recipes match.</ComboboxEmpty>
						<ComboboxList>
							{#snippet children(state)}
								{#each state.items.map(optionOf) as item (item.value)}
									<ComboboxItem value={item.value} label={item.label} keywords={item.keywords}>
										{item.label}
									</ComboboxItem>
								{/each}
							{/snippet}
						</ComboboxList>
					</ComboboxContent>
				</Combobox>
			</Field>
			<Field>
				<FieldLabel>Servings to cook</FieldLabel>
				<NumberInput bind:value={() => (chosen?.servings ? (fixed ?? servings) : servings), (next) => (servings = next)} min={1} max={100} disabled={!chosen?.servings || fixed !== null}>
					<NumberInputGroup>
						<NumberInputDecrement aria-label="Fewer servings" />
						<NumberInputControl />
						<NumberInputIncrement aria-label="More servings" />
					</NumberInputGroup>
				</NumberInput>
				{#if chosen && !chosen.servings}
					<FieldDescription>This recipe doesn't say how many it serves, so it's planned as written.</FieldDescription>
				{:else if fixed !== null}
					<FieldDescription>Dinner on {dayName} is for {servingsLabel(fixed)}. Change it on the day.</FieldDescription>
				{/if}
			</Field>
		{:else}
			<Field>
				<FieldLabel>Dish or note</FieldLabel>
				<Input bind:value={name} placeholder="Leftovers, eating out, pizza…" maxlength={200} />
			</Field>
		{/if}

		<MealLabelField {labels} bind:choice bind:custom />

		{#if error}
			<p class="error" role="alert">{error}</p>
		{/if}

		<div class="buttons">
			<DialogClose>Cancel</DialogClose>
			<DialogClose data-variant="solid" action={add}>Add to plan</DialogClose>
		</div>
	</DialogContent>
</Dialog>

<style>
	:global(.add-meal-dialog) {
		display: grid;
		gap: 1rem;
		width: min(28rem, calc(100vw - 2rem));
	}

	.heading {
		display: grid;
		gap: 0.25rem;
	}

	.combo {
		display: flex;
		gap: 0.25rem;
	}

	.combo :global([data-slot='combobox-input']) {
		flex: 1;
		min-width: 0;
	}

	:global(.recipe-list) {
		max-height: min(18rem, var(--available-height));
		overflow: auto;
	}

	.error {
		color: var(--ui-destructive);
		font-weight: 600;
	}

	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}

	:global(.add-meal) {
		width: 100%;
		justify-content: center;
		gap: 0.375rem;
		border-style: dashed;
	}

	:global(.add-meal svg) {
		width: 1rem;
		height: 1rem;
	}
</style>
