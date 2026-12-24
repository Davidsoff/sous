<script lang="ts">
	import {
		Combobox,
		ComboboxContent,
		ComboboxEmpty,
		ComboboxInput,
		ComboboxItem,
		ComboboxList,
		ComboboxTrigger
	} from '@ui-sdk/svelte/combobox';
	import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@ui-sdk/svelte/dialog';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/svelte/segmented-control';
	import { toast } from '@ui-sdk/svelte/toast';
	import DialogActions from './DialogActions.svelte';
	import Icon from './Icon.svelte';
	import MealLabelField from './MealLabelField.svelte';
	import ServingsInput from './ServingsInput.svelte';
	import { api } from '../ui/api';
	import { refresh } from '../ui/kit';
	import { isDinner, servingsLabel } from '../cooklang/dinner';
	import { mealLabelProblem } from '../cooklang/menu';
	import { addMealBody, chosenLabel, recipeMatches, recipeOptions, shortDate, type PlanRecipe } from '../ui/plan';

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
	let query = $state('');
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
		kind = recipes.length > 0 ? 'recipe' : 'item';
		recipe = null;
		query = '';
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

	function problem(): string | null {
		if (kind === 'recipe' && !recipe) return 'Choose a recipe to add.';
		if (kind === 'item' && !name.trim()) return 'Write what to add, like Leftovers.';
		return mealLabelProblem(chosenLabel(choice, custom));
	}

	async function add() {
		const invalid = problem();
		if (invalid) throw new Error(invalid);
		const body = addMealBody({
			date,
			label: chosenLabel(choice, custom),
			recipe: kind === 'recipe' ? recipe : null,
			name,
			servings: chosen?.servings ? (fixed ?? servings) : null
		});
		await api('/api/plan', { json: body });
		const what = kind === 'recipe' ? (chosen?.title ?? 'The recipe') : name.trim();
		toast.success(`Planned ${what} on ${dayName}`);
		await refresh();
	}
</script>

<Dialog onOpenChange={reset}>
	<DialogTrigger data-print-hide class="add-meal">
		<Icon name="plus" />
		<span>Add dish <span class="visually-hidden">on {dayName}</span></span>
	</DialogTrigger>
	<DialogBackdrop />
	<DialogContent class="add-meal-dialog">
		<div class="heading">
			<DialogTitle>Add a dish on {dayName}</DialogTitle>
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
				<Combobox items={recipeMatches(options, query, recipe)} bind:value={() => recipe, chooseRecipe} bind:query>
					<div class="combo">
						<ComboboxInput placeholder="Search by title, tag or ingredient" />
						<ComboboxTrigger aria-label="Show recipes" />
					</div>
					<ComboboxContent class="recipe-list">
						<ComboboxEmpty>No recipes match.</ComboboxEmpty>
						<ComboboxList>
							{#snippet children(state)}
								{#each state.items.map((option) => optionOf(option)) as item (item.value)}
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
				<ServingsInput
					bind:value={() => (chosen?.servings ? (fixed ?? servings) : servings), (next) => (servings = next)}
					disabled={!chosen?.servings || fixed !== null}
				/>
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

		<DialogActions bind:error confirmLabel="Add to plan" action={add} />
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
