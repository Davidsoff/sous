<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldLabel } from '@ui-sdk/svelte/field';
	import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from '@ui-sdk/svelte/number-input';
	import { Popover, PopoverClose, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@ui-sdk/svelte/popover';
	import { toast } from '@ui-sdk/svelte/toast';
	import { servingsLabel } from '../cooklang/dinner';
	import type { PlanDay } from '../server/services/plan';
	import { api, errorMessage } from '../ui/api';
	import { refresh } from '../ui/kit';
	import { dinnerServingsBody, dinnerText } from '../ui/plan';

	interface Props {
		week: string;
		day: PlanDay;
		weekServings: number | null;
	}

	let { week, day, weekServings }: Props = $props();

	const fallback = $derived(weekServings === null ? "each recipe's own servings" : `the week's ${servingsLabel(weekServings)}`);

	async function save(servings: number | null) {
		try {
			await api('/api/plan', { json: dinnerServingsBody(week, day.date, servings) });
		} catch (error) {
			toast.error(`Couldn't change dinner on ${day.name}: ${errorMessage(error)}`);
			return;
		}
		toast.success(servings === null ? `Dinner on ${day.name} uses ${fallback} again` : `Dinner on ${day.name} is for ${servingsLabel(servings)}`);
		await refresh();
	}

	function commit(next: number | null) {
		if (next === day.dinner.servings) return;
		if (next !== null) void save(next);
		else if (day.dinner.changed) void save(null);
	}
</script>

<div class="dinner" data-changed={day.dinner.changed || undefined}>
	<span class="text">{dinnerText(day.dinner)}</span>
	<Popover presentation="auto">
		<PopoverTrigger class="dinner-change" data-size="sm" data-variant="ghost" data-print-hide>
			Change <span class="visually-hidden">dinner on {day.name}</span>
		</PopoverTrigger>
		<PopoverContent class="dinner-popover" align="start">
			<PopoverTitle>Dinner on {day.name}</PopoverTitle>
			<PopoverDescription>
				{day.dinner.changed ? `This day is changed. Without the change it uses ${fallback}.` : `This day uses ${fallback}.`}
			</PopoverDescription>
			<Field>
				<FieldLabel>Dinner servings for {day.name}</FieldLabel>
				<NumberInput value={day.dinner.servings} min={1} max={100} onValueCommit={commit}>
					<NumberInputGroup>
						<NumberInputDecrement aria-label="Fewer servings" />
						<NumberInputControl />
						<NumberInputIncrement aria-label="More servings" />
					</NumberInputGroup>
				</NumberInput>
			</Field>
			<div class="buttons">
				{#if day.dinner.changed}
					<Button onclick={() => save(null)}>
						{weekServings === null ? 'Use recipe servings' : "Use the week's servings"} <span class="visually-hidden">on {day.name}</span>
					</Button>
				{/if}
				<PopoverClose data-variant="solid">Done</PopoverClose>
			</div>
		</PopoverContent>
	</Popover>
</div>

<style>
	.dinner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem 0.5rem;
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	.dinner[data-changed] .text {
		padding: 0 0.5rem;
		border-radius: 999px;
		background: var(--sous-accent-soft);
		color: var(--ui-foreground);
		font-weight: 600;
	}

	:global(.dinner-popover) {
		display: grid;
		gap: 0.75rem;
		width: min(20rem, calc(100vw - 2rem));
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
