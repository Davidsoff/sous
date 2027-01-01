<script lang="ts" module>
	export interface MovePayload {
		ref: string;
		date: string;
		title: string;
		label: string | null;
		// The servings of the planned dish and of its recipe. Null for a dish or a recipe without them.
		servings: number | null;
		recipeServings: number | null;
	}
</script>

<script lang="ts">
	import { DateInput } from '@ui-sdk/svelte/date-input';
	import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle, type DialogController } from '@ui-sdk/svelte/dialog';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { toast } from '@ui-sdk/svelte/toast';
	import DialogActions from './DialogActions.svelte';
	import MealLabelField from './MealLabelField.svelte';
	import Notice from './Notice.svelte';
	import { api } from '../ui/api';
	import { createDinnerLookup } from '../ui/dinner-lookup.svelte';
	import { refresh } from '../ui/kit';
	import { refreshOnStatus } from '../ui/mutate';
	import { chosenLabel, labelChoice, shortDate } from '../ui/plan';
	import { weekdayName } from '../cooklang/calendar';
	import { isDinner } from '../cooklang/dinner';
	import { mealLabelProblem } from '../cooklang/menu';

	interface Props {
		controller: DialogController<MovePayload>;
		labels: string[];
	}

	let { controller, labels }: Props = $props();

	let payload = $state<MovePayload | null>(null);
	let date = $state<string | null>(null);
	let choice = $state('Dinner');
	let custom = $state('');
	let error = $state('');
	let isOpen = $state(false);

	const recipeServings = $derived(payload?.recipeServings ?? null);
	// Only a recipe with servings follows the dinner servings of a day.
	const dinner = createDinnerLookup(() => (isOpen && recipeServings !== null && isDinner(chosenLabel(choice, custom)) ? date : null));
	const note = $derived(dinner.note(payload?.servings ?? null, recipeServings));

	function load(next: unknown) {
		const move = (next as MovePayload | undefined) ?? null;
		payload = move;
		date = move?.date ?? null;
		({ choice, custom } = labelChoice(move?.label ?? null, labels));
		error = '';
	}

	async function move() {
		if (!payload) return;
		if (!date) throw new Error('Enter the whole date to move it to.');
		const toLabel = chosenLabel(choice, custom);
		const invalid = mealLabelProblem(toLabel);
		if (invalid) throw new Error(invalid);
		const json = { action: 'move', ref: payload.ref, toDate: date, toLabel };
		await refreshOnStatus([404], () => api('/api/plan', { json }));
		toast.success(`Moved ${payload.title} to ${weekdayName(date)} ${shortDate(date)}`);
		await refresh();
	}
</script>

<Dialog
	{controller}
	onPayloadChange={load}
	onOpenChange={(open) => {
		isOpen = open;
		if (open) load(controller.getPayload());
	}}
>
	<DialogBackdrop />
	<DialogContent class="move-meal-dialog">
		<div class="heading">
			<DialogTitle>Move {payload?.title ?? 'dish'}</DialogTitle>
			{#if payload}
				<DialogDescription>Planned on {weekdayName(payload.date)} {shortDate(payload.date)}.</DialogDescription>
			{/if}
		</div>
		<Field>
			<FieldLabel>New date</FieldLabel>
			<DateInput bind:value={date} />
			{#if note}<FieldDescription>{note}</FieldDescription>{/if}
		</Field>
		{#if dinner.problem}<Notice role="alert" tone="error" title={dinner.problem.title} messages={[dinner.problem.message]} />{/if}
		<MealLabelField {labels} bind:choice bind:custom />
		<DialogActions bind:error confirmLabel="Move dish" action={move} />
	</DialogContent>
</Dialog>

<style>
	:global(.move-meal-dialog) {
		display: grid;
		gap: 1rem;
		width: min(26rem, calc(100vw - 2rem));
	}

	.heading {
		display: grid;
		gap: 0.25rem;
	}
</style>
