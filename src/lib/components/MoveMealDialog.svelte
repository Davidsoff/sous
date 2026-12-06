<script lang="ts" module>
	import type { EntryRef } from '../ui/plan';

	export interface MovePayload {
		ref: EntryRef;
		title: string;
		label: string | null;
	}
</script>

<script lang="ts">
	import { DateInput } from '@ui-sdk/svelte/date-input';
	import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle, type DialogController } from '@ui-sdk/svelte/dialog';
	import { Field, FieldLabel } from '@ui-sdk/svelte/field';
	import { toast } from '@ui-sdk/svelte/toast';
	import MealLabelField from './MealLabelField.svelte';
	import { api } from '../ui/api';
	import { refresh } from '../ui/kit';
	import { chosenLabel, labelChoice, moveBody, shortDate } from '../ui/plan';
	import { weekdayName } from '../cooklang/calendar';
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

	function load(next: unknown) {
		const move = (next as MovePayload | undefined) ?? null;
		payload = move;
		date = move?.ref.date ?? null;
		({ choice, custom } = labelChoice(move?.label ?? null, labels));
		error = '';
	}

	async function move() {
		error = '';
		if (!payload) return;
		if (!date) error = 'Enter the whole date to move it to.';
		else error = mealLabelProblem(chosenLabel(choice, custom)) ?? '';
		if (error || !date) throw new Error(error);
		try {
			await api('/api/plan', { json: moveBody(payload.ref, date, chosenLabel(choice, custom)) });
		} catch (failure) {
			error = failure instanceof Error ? failure.message : String(failure);
			throw failure;
		}
		toast.success(`Moved ${payload.title} to ${weekdayName(date)} ${shortDate(date)}`);
		await refresh();
	}
</script>

<Dialog {controller} onPayloadChange={load} onOpenChange={(open) => open && load(controller.getPayload())}>
	<DialogBackdrop />
	<DialogContent class="move-meal-dialog">
		<div class="heading">
			<DialogTitle>Move {payload?.title ?? 'meal'}</DialogTitle>
			{#if payload}
				<DialogDescription>Planned on {weekdayName(payload.ref.date)} {shortDate(payload.ref.date)}.</DialogDescription>
			{/if}
		</div>
		<Field>
			<FieldLabel>New date</FieldLabel>
			<DateInput bind:value={date} />
		</Field>
		<MealLabelField {labels} bind:choice bind:custom />
		{#if error}
			<p class="error" role="alert">{error}</p>
		{/if}
		<div class="buttons">
			<DialogClose>Cancel</DialogClose>
			<DialogClose data-variant="solid" action={move}>Move meal</DialogClose>
		</div>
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

	.error {
		color: var(--ui-destructive);
		font-weight: 600;
	}

	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
