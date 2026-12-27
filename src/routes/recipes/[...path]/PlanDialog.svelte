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
	import { isoWeek, weekdayName } from '#lib/cooklang/calendar.ts';
	import { defined } from '#lib/cooklang/defined.ts';
	import { isDinner } from '#lib/cooklang/dinner.ts';
	import { mealLabelProblem } from '#lib/cooklang/menu.ts';
	import type { WeekView } from '#lib/server/services/plan.ts';
	import { api, errorMessage } from '#lib/ui/api.ts';
	import { refresh } from '#lib/ui/kit.ts';
	import { addMealBody, chosenLabel, dinnerNote, localIsoDate, mealLabels } from '#lib/ui/plan.ts';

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

	// The answer of the server for `dinnerDate`. Null while Sous waits for it.
	let dinner = $state.raw<{ servings: number | null; problem: string | null } | null>(null);
	// Null if the servings field does not depend on the dinner servings of a day.
	const dinnerDate = $derived(isOpen && baseServings && typeof date === 'string' && isDinner(chosenLabel(choice, custom)) ? date : null);
	const isWaiting = $derived(dinnerDate !== null && dinner === null);
	const fixed = $derived(dinner?.servings ?? null);
	const note = $derived.by(() => {
		if (dinnerDate === null) return null;
		const day = weekdayName(dinnerDate);
		if (dinner === null) return `Sous looks up the dinner servings on ${day}…`;
		if (dinner.problem !== null) return `If dinner on ${day} already has a number of servings, Sous uses that number.`;
		return dinnerNote(day, fixed, planServings, baseServings);
	});

	async function readDinner(day: string): Promise<NonNullable<typeof dinner>> {
		try {
			const { days, problem } = await api<WeekView>(`/api/plan/${isoWeek(day)}`);
			return { servings: defined(days.find((each) => each.date === day)).dinner.servings, problem };
		} catch (error_) {
			return { servings: null, problem: errorMessage(error_) };
		}
	}

	$effect(() => {
		const day = dinnerDate;
		let isCurrent = true;
		const load = async () => {
			if (day === null) return;
			const answer = await readDinner(day);
			// An answer for an earlier choice says nothing about the date that the dialog shows now.
			if (isCurrent) dinner = answer;
		};
		// eslint-disable-next-line @typescript-eslint/no-floating-promises -- readDinner() returns its errors, and the dialog shows them
		void load();
		return () => {
			isCurrent = false;
			dinner = null;
		};
	});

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
		await api('/api/plan', { json: addMealBody({ date, label, recipe: path, name: '', servings: fixed ?? planServings, baseServings }) });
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
					<ServingsInput bind:value={() => fixed ?? planServings, (next) => (planServings = next)} disabled={isWaiting || fixed !== null} />
					{#if note}<FieldDescription>{note}</FieldDescription>{/if}
				</Field>
				{#if dinnerDate !== null && dinner !== null && dinner.problem !== null}
					<Notice
						role="alert"
						tone="error"
						title="Couldn’t read the dinner servings on {weekdayName(dinnerDate)}"
						messages={[dinner.problem]}
					/>
				{/if}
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
