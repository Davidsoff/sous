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
	import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@ui-sdk/svelte/dialog';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from '@ui-sdk/svelte/number-input';
	import { toast } from '@ui-sdk/svelte/toast';
	import Icon from '#lib/components/Icon.svelte';
	import { api, errorMessage } from '#lib/ui/api.ts';
	import { refresh } from '#lib/ui/kit.ts';
	import { addMealBody, localIsoDate } from '#lib/ui/plan.ts';

	interface Props {
		path: string;
		title: string;
		baseServings: number | null;
		servings: number | null;
	}

	let { path, title, baseServings, servings }: Props = $props();

	let date = $state<DatePickerValue>(null);
	let label = $state('Dinner');
	let planServings = $state<number | null>(null);
	let problem = $state('');

	function reset(open: boolean) {
		if (!open) return;
		date = localIsoDate(new Date());
		planServings = servings;
		problem = '';
	}

	async function add() {
		problem = '';
		if (typeof date !== 'string') {
			problem = 'Choose a date.';
			throw new Error(problem);
		}
		try {
			await api('/api/plan', { json: addMealBody({ date, label, recipe: path, name: '', servings: planServings, baseServings }) });
		} catch (error) {
			problem = errorMessage(error);
			throw error;
		}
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
			<Field>
				<FieldLabel>Meal</FieldLabel>
				<Input bind:value={label} placeholder="Breakfast, Lunch, Dinner…" />
				<FieldDescription>Leave it empty to add the recipe without a meal.</FieldDescription>
			</Field>
			{#if baseServings}
				<Field>
					<FieldLabel>Servings to plan</FieldLabel>
					<NumberInput bind:value={planServings} min={1} max={100}>
						<NumberInputGroup>
							<NumberInputDecrement aria-label="Fewer servings to plan" />
							<NumberInputControl />
							<NumberInputIncrement aria-label="More servings to plan" />
						</NumberInputGroup>
					</NumberInput>
				</Field>
			{/if}
		</div>
		{#if problem}
			<p class="problem" role="alert">{problem}</p>
		{/if}
		<div class="buttons">
			<DialogClose>Cancel</DialogClose>
			<DialogClose data-variant="solid" value="plan" action={add}>Plan meal</DialogClose>
		</div>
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

	.problem {
		color: var(--ui-destructive);
		font-weight: 600;
	}

	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
