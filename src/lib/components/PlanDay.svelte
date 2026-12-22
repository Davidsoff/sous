<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import type { DialogController } from '@ui-sdk/svelte/dialog';
	import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@ui-sdk/svelte/menu';
	import AddMealDialog from './AddMealDialog.svelte';
	import type { ConfirmDialogAsk } from './confirm-dialog.svelte';
	import DayDinner from './DayDinner.svelte';
	import Icon from './Icon.svelte';
	import type { MovePayload } from './MoveMealDialog.svelte';
	import RecipeImage from './RecipeImage.svelte';
	import type { PlanDay, PlanEntry } from '../server/services/plan';
	import { api, recipeUrl } from '../ui/api';
	import { inBackground } from '../ui/background';
	import { cookUrl } from '../ui/links';
	import { mutate } from '../ui/mutate';
	import { entryAmount, entryServings, mealHeading, removeBody, shortDate, type PlanRecipe } from '../ui/plan';

	interface Props {
		week: string;
		weekServings: number | null;
		day: PlanDay;
		today: boolean;
		recipes: PlanRecipe[];
		servingsOf: Map<string, number | null>;
		labels: string[];
		mover: DialogController<MovePayload>;
		confirmRemove: ConfirmDialogAsk;
	}

	let { week, weekServings, day, today, recipes, servingsOf, labels, mover, confirmRemove }: Props = $props();

	function recipeServings(entry: PlanEntry): number | null {
		return entry.path ? (servingsOf.get(entry.path) ?? null) : null;
	}

	async function remove(entry: PlanEntry, meal: number, index: number) {
		const isConfirmed = await confirmRemove({
			title: `Remove ${entry.title} from ${day.name}?`,
			description: 'It comes off the plan. The recipe itself stays in your library.',
			confirmLabel: 'Remove from plan',
			cancelLabel: 'Keep it',
			agentConfirm: `Removes ${entry.title} from the plan for ${day.name}`
		});
		if (!isConfirmed) return;
		await mutate(() => api('/api/plan', { json: removeBody({ date: day.date, meal, entry: index }) }), {
			failure: `Couldn’t remove ${entry.title}`,
			success: `Removed ${entry.title} from ${day.name}`
		});
	}
</script>

<section class="day" aria-labelledby="day-{day.date}" aria-current={today ? 'date' : undefined} data-today={today || undefined}>
	<h2 id="day-{day.date}">
		<span class="name">{day.name}</span>
		<span class="date">{shortDate(day.date)}</span>
		{#if today}<span class="badge">Today</span>{/if}
	</h2>

	<DayDinner {week} {day} {weekServings} />

	{#if day.meals.length === 0}
		<p class="empty">Nothing planned</p>
	{/if}

	{#each day.meals as meal, m (`${String(m)}-${String(meal.label)}`)}
		<div class="meal">
			<h3>{mealHeading(meal.label)}</h3>
			<ul>
				{#each meal.entries as entry, e (`${String(m)}-${String(e)}-${entry.path ?? entry.name}`)}
					{const amount = $derived(entryAmount(entry.kind, entry.quantity, recipeServings(entry)))}
					<li class="entry" data-missing={!entry.found || undefined}>
						{#if entry.kind === 'recipe'}
							<div class="thumb"><RecipeImage src={entry.image} alt="" aspect="1 / 1" /></div>
						{/if}
						<div class="text">
							{#if entry.kind === 'recipe' && entry.found && entry.path}
								{@const href = recipeUrl(entry.path)}
								<Button>
									{#snippet render({ props })}
										<a {...props} class="title link" {href}>
											<span class="visually-hidden">Open</span>
											{entry.title}
											<span class="visually-hidden">on {day.name}</span>
										</a>
									{/snippet}
								</Button>
							{:else}
								<span class="title">{entry.title}</span>
							{/if}
							{#if amount}<span class="amount">{amount}</span>{/if}
							{#if !entry.found}<span class="missing">Recipe not found</span>{/if}
						</div>
						<Menu>
							<MenuTrigger class="entry-actions" aria-label="Actions for {entry.title} on {day.name}" data-print-hide>
								<Icon name="more" />
							</MenuTrigger>
							<MenuContent align="end">
								{#if entry.kind === 'recipe' && entry.found && entry.path}
									{@const path = entry.path}
									<MenuItem>
										{#snippet render({ props })}
											<a {...props} href={cookUrl(path, entryServings(entry.quantity, recipeServings(entry)))}>Cook</a>
										{/snippet}
									</MenuItem>
									<MenuItem>
										{#snippet render({ props })}
											<a {...props} href={recipeUrl(path)}>Open recipe</a>
										{/snippet}
									</MenuItem>
								{/if}
								<MenuItem
									onSelect={() => {
										inBackground(
											mover.open({ payload: { ref: { date: day.date, meal: m, entry: e }, title: entry.title, label: meal.label } }),
											`Couldn’t move ${entry.title}`
										);
									}}
								>
									Move to another day…
								</MenuItem>
								<MenuSeparator />
								<MenuItem
									destructive
									onSelect={() => {
										inBackground(remove(entry, m, e), `Couldn’t remove ${entry.title}`);
									}}
								>
									Remove
								</MenuItem>
							</MenuContent>
						</Menu>
					</li>
				{/each}
			</ul>
		</div>
	{/each}

	<AddMealDialog date={day.date} dayName={day.name} dinnerServings={day.dinner.servings} {recipes} {labels} />
</section>

<style>
	.day {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		min-width: 0;
		padding: 0.875rem;
		border: 1px solid var(--ui-border);
		border-radius: calc(var(--ui-radius) * 1.5);
		background: var(--sous-surface);
		container-type: inline-size;
	}

	.day[data-today] {
		border-color: var(--ui-primary);
		box-shadow: inset 0 0 0 1px var(--ui-primary);
	}

	h2 {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.25rem 0.5rem;
		font-size: 1.125rem;
	}

	.date {
		color: var(--ui-muted-foreground);
		font-family: var(--ui-font-sans);
		font-size: 0.875rem;
		font-weight: 400;
	}

	.badge {
		padding: 0 0.5rem;
		border-radius: 999px;
		background: var(--ui-primary);
		color: var(--ui-primary-foreground);
		font-family: var(--ui-font-sans);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.5rem;
	}

	.empty {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	.meal {
		display: grid;
		gap: 0.375rem;
	}

	h3 {
		color: var(--ui-muted-foreground);
		font-size: 0.75rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	ul {
		display: grid;
		gap: 0.375rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.entry {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}

	.thumb {
		flex: none;
		width: 2.5rem;
	}

	.text {
		display: grid;
		flex: 1;
		min-width: 0;
	}

	/* Reset web.css's button look: the title stays a plain link, as app.css styles one. */
	.link {
		display: inline;
		height: auto;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
		color: var(--ui-primary);
		font: inherit;
		white-space: normal;
		text-align: start;
		user-select: auto;
		text-decoration: underline;
		text-decoration-color: color-mix(in oklab, currentcolor 45%, transparent);
		text-underline-offset: 0.2em;
	}

	.link:hover {
		text-decoration-color: currentcolor;
	}

	.title {
		overflow-wrap: anywhere;
		font-weight: 600;
	}

	.amount {
		color: var(--ui-muted-foreground);
		font-size: 0.8125rem;
	}

	.missing {
		color: var(--sous-warning);
		font-size: 0.8125rem;
		font-weight: 600;
	}

	:global(.entry-actions) {
		flex: none;
	}

	:global(.entry-actions svg) {
		width: 1.125rem;
		height: 1.125rem;
	}

	/* The seven-column week leaves too little room beside a photo and a menu. */
	@container (max-width: 11rem) {
		.thumb {
			display: none;
		}

		.entry {
			flex-wrap: wrap;
		}

		.text {
			flex-basis: 100%;
		}

		:global(.entry-actions) {
			margin-inline-start: auto;
		}
	}

	@media print {
		.day {
			break-inside: avoid;
		}

		.link {
			color: inherit;
			text-decoration: none;
		}
	}
</style>
