<script lang="ts">
	import {
		CalendarGrid,
		CalendarHeading,
		CalendarNext,
		CalendarPrevious,
		DatePicker,
		DatePickerContent,
		DatePickerInput,
		DatePickerTrigger,
		type DatePickerValue
	} from '@ui-sdk/svelte/date-picker';
	import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@ui-sdk/svelte/dialog';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { toast } from '@ui-sdk/svelte/toast';
	import DialogActions from '#lib/components/DialogActions.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MealLabelField from '#lib/components/MealLabelField.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import ServingsInput from '#lib/components/ServingsInput.svelte';
	import { isDinner } from '#lib/cooklang/dinner.ts';
	import { mealLabelProblem } from '#lib/cooklang/menu.ts';
	import { api } from '#lib/ui/api.ts';
	import { createDinnerLookup } from '#lib/ui/dinner-lookup.svelte.ts';
	import { refresh } from '#lib/ui/kit.ts';
	import { addMealBody, chosenLabel, localIsoDate, mealLabels } from '#lib/ui/plan.ts';

	interface Props {
		path: string;
		title: string;
		baseServings: number | null;
		servings: number | null;
	}

	let { path, title, baseServings, servings }: Props = $props();

	const labels = mealLabels([]);
	let date = $state<DatePickerValue>(null);
	let choice = $state('Dinner');
	let custom = $state('');
	let planServings = $state<number | null>(null);
	let error = $state('');
	let isOpen = $state(false);

	// Only a dinner has servings that a day can fix.
	const dinner = createDinnerLookup(() =>
		isOpen && baseServings && typeof date === 'string' && isDinner(chosenLabel(choice, custom)) ? date : null
	);
	const note = $derived(dinner.note(planServings, baseServings));

	function reset(open: boolean) {
		isOpen = open;
		if (!open) return;
		date = localIsoDate(new Date());
		choice = 'Dinner';
		custom = '';
		planServings = servings;
		error = '';
	}

	async function add() {
		if (typeof date !== 'string') throw new TypeError('Choose a date.');
		const label = chosenLabel(choice, custom);
		const invalid = mealLabelProblem(label);
		if (invalid) throw new Error(invalid);
		await api('/api/plan', {
			json: addMealBody({ date, label, recipe: path, name: '', servings: dinner.servings ?? planServings, baseServings })
		});
		toast.success(`Planned ${title} for ${date}`, { action: { label: 'Open plan', href: '/plan' } });
		await refresh();
	}
</script>

<Dialog onOpenChange={reset}>
	<DialogTrigger>Add to plan</DialogTrigger>
	<DialogBackdrop />
	<DialogContent class="plan-dialog">
		<DialogTitle>Plan {title}</DialogTitle>
		<DialogDescription>Pick a day and a meal. It shows up on that week’s plan.</DialogDescription>
		<div class="fields">
			<Field>
				<FieldLabel>Date</FieldLabel>
				<DatePicker bind:value={date} required>
					<div>
						<DatePickerInput />
						<DatePickerTrigger aria-label="Choose a date"><Icon name="plan" /></DatePickerTrigger>
					</div>
					<!-- The default calendar's header row is unstyled, and its text chevrons sit beside web.css's own. -->
					<DatePickerContent>
						<CalendarPrevious data-variant="ghost"><Icon name="chevron-left" /></CalendarPrevious>
						<CalendarHeading />
						<CalendarNext data-variant="ghost"><Icon name="chevron-right" /></CalendarNext>
						<CalendarGrid />
					</DatePickerContent>
				</DatePicker>
			</Field>
			<MealLabelField {labels} bind:choice bind:custom />
			{#if baseServings}
				<Field>
					<FieldLabel>Servings to plan</FieldLabel>
					<ServingsInput
						bind:value={() => dinner.servings ?? planServings, (next) => (planServings = next)}
						disabled={dinner.isWaiting || dinner.servings !== null}
					/>
					{#if note}<FieldDescription>{note}</FieldDescription>{/if}
				</Field>
				{#if dinner.problem}<Notice role="alert" tone="error" title={dinner.problem.title} messages={[dinner.problem.message]} />{/if}
			{/if}
		</div>
		<DialogActions bind:error confirmLabel="Plan dish" action={add} />
	</DialogContent>
</Dialog>

<style>
	:global(.plan-dialog) {
		display: grid;
		gap: 1rem;
		width: min(28rem, calc(100vw - 2rem));
	}

	.fields {
		display: grid;
		gap: 1rem;
	}
</style>
