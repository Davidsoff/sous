<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldLabel } from '@ui-sdk/svelte/field';
	import { Popover, PopoverClose, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@ui-sdk/svelte/popover';
	import ServingsInput from './ServingsInput.svelte';
	import { servingsLabel } from '../cooklang/dinner';
	import type { PlanDay } from '../server/services/plan';
	import { api } from '../ui/api';
	import { inBackground } from '../ui/background';
	import { mutate } from '../ui/mutate';
	import { dinnerServingsBody, dinnerText } from '../ui/plan';

	interface Props {
		week: string;
		day: PlanDay;
		weekServings: number | null;
	}

	let { week, day, weekServings }: Props = $props();

	const fallback = $derived(weekServings === null ? "each recipe's own servings" : `the week's ${servingsLabel(weekServings)}`);

	async function save(servings: number | null) {
		await mutate(() => api('/api/plan', { json: dinnerServingsBody(week, day.date, servings) }), {
			failure: `Couldn’t change dinner on ${day.name}`,
			success:
				servings === null ? `Dinner on ${day.name} uses ${fallback} again` : `Dinner on ${day.name} is for ${servingsLabel(servings)}`
		});
	}

	function commit(next: number | null) {
		if (next === day.dinner.servings) return;
		if (next !== null) inBackground(save(next), `Couldn’t change dinner on ${day.name}`);
		else if (day.dinner.changed) inBackground(save(null), `Couldn’t change dinner on ${day.name}`);
	}
</script>

<!-- The list item makes the dinner text the row of the Change button, so an agent reads it while the popover is closed. -->
<ul class="dinner-row">
	<li class="dinner" data-changed={day.dinner.changed || undefined}>
		<span class="text">{dinnerText(day.dinner)}</span>
		<Popover presentation="auto">
			<PopoverTrigger class="dinner-change" data-print-hide>
				Change <span class="visually-hidden">dinner on {day.name}</span>
			</PopoverTrigger>
			<PopoverContent class="dinner-popover" align="start">
				<PopoverTitle>Dinner on {day.name}</PopoverTitle>
				<PopoverDescription>
					{day.dinner.changed ? `This day is changed. Without the change it uses ${fallback}.` : `This day uses ${fallback}.`}
				</PopoverDescription>
				<Field>
					<FieldLabel>Dinner servings for {day.name}</FieldLabel>
					<ServingsInput value={day.dinner.servings} onCommit={commit} />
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
	</li>
</ul>

<style>
	.dinner-row {
		margin: 0;
		padding: 0;
		list-style: none;
	}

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
		color: var(--ui-foreground);
		font-weight: 700;
	}

	/* It looks like a link in the text. On a touch screen, ui-sdk makes its target 44px high. */
	:global(.dinner-change) {
		height: 1.5rem;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font-size: inherit;
		font-weight: inherit;
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}

	:global(.dinner-change:hover) {
		color: var(--ui-foreground);
	}

	:global(.dinner-popover) {
		display: grid;
		gap: 0.75rem;
		width: min(20rem, calc(100vw - 2rem));
	}

	/* On a phone the popover is a sheet at the bottom, as wide as the screen. */
	:global(.dinner-popover[data-presentation='sheet']) {
		width: 100%;
		max-width: none;
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
