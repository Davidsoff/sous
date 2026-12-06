<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import { createDialogController } from '@ui-sdk/svelte/dialog';
	import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from '@ui-sdk/svelte/number-input';
	import { toast } from '@ui-sdk/svelte/toast';
	import ConfirmDialog, { createConfirmDialog } from '#lib/components/ConfirmDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MoveMealDialog, { type MovePayload } from '#lib/components/MoveMealDialog.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import PlanDay from '#lib/components/PlanDay.svelte';
	import { servingsLabel } from '#lib/cooklang/dinner.ts';
	import { api, errorMessage, recipeUrl } from '#lib/ui/api.ts';
	import { refresh } from '#lib/ui/kit.ts';
	import {
		currentWeek,
		dinnerServingsBody,
		entryAmount,
		localIsoDate,
		mealHeading,
		mealLabels,
		planUrl,
		plannedCount,
		shortDate,
		weekRange,
		weekTitle
	} from '#lib/ui/plan.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The server's clock may be in another time zone than the browser's.
	let browserToday = $state<string | null>(null);
	onMount(() => {
		browserToday = localIsoDate();
	});
	const today = $derived(browserToday ?? data.today);

	const view = $derived(data.view);
	const title = $derived(weekTitle(view.week));
	const thisWeek = $derived(currentWeek(new Date(`${today}T12:00:00`)));
	const labels = $derived(mealLabels([...view.days, ...view.other].flatMap((day) => day.meals.map((meal) => meal.label))));
	const planned = $derived(plannedCount(view.days) + plannedCount(view.other));
	const servingsOf = $derived(new Map(data.recipes.map((recipe) => [recipe.path, recipe.servings])));

	const mover = createDialogController<MovePayload>();
	const confirmRemove = createConfirmDialog();

	async function addToShopping() {
		try {
			await api('/api/shopping', { json: { action: 'add-recipes', recipes: [{ path: view.file }] } });
		} catch (error) {
			toast.error(`Couldn't add ${title} to the shopping list: ${errorMessage(error)}`);
			return;
		}
		toast.success(`Added ${title} to the shopping list`, { action: { label: 'Open shopping list', href: '/shopping' } });
		await refresh();
	}

	async function setDinner(servings: number | null) {
		if (servings === view.dinnerServings) return;
		try {
			await api('/api/plan', { json: dinnerServingsBody(view.week, null, servings) });
		} catch (error) {
			toast.error(`Couldn't change the dinner servings: ${errorMessage(error)}`);
			return;
		}
		toast.success(servings === null ? `Dinners in ${title} use each recipe's servings` : `Dinners in ${title} are for ${servingsLabel(servings)}`);
		await refresh();
	}
</script>

<PageHeader {title} description={weekRange(view.week)}>
	{#snippet actions()}
		<Button data-variant="solid" disabled={!view.exists || planned === 0} onclick={addToShopping}>
			<Icon name="shopping" />
			<span>Add this week to shopping list</span>
		</Button>
	{/snippet}
</PageHeader>

<nav class="weeks" aria-label="Weeks" data-print-hide>
	<Button>
		{#snippet render({ props })}
			<a {...props} href={planUrl(view.previous)}>Previous week</a>
		{/snippet}
	</Button>
	<Button disabled={view.week === thisWeek}>
		{#snippet render({ props })}
			<a {...props} href={planUrl(thisWeek)}>This week</a>
		{/snippet}
	</Button>
	<Button>
		{#snippet render({ props })}
			<a {...props} href={planUrl(view.next)}>Next week</a>
		{/snippet}
	</Button>
</nav>

<div class="dinner-week">
	<div class="dinner-control">
		<span aria-hidden="true">Dinner for</span>
		<NumberInput value={view.dinnerServings} min={1} max={100} onValueCommit={setDinner}>
			<NumberInputGroup class="dinner-servings">
				<NumberInputDecrement aria-label="Fewer servings" data-print-hide />
				<NumberInputControl aria-label="Dinner servings for this week" placeholder="–" />
				<NumberInputIncrement aria-label="More servings" data-print-hide />
			</NumberInputGroup>
		</NumberInput>
		<span aria-hidden="true">{view.dinnerServings === 1 ? 'serving' : 'servings'}</span>
		{#if view.dinnerServings !== null}
			<Button data-size="sm" data-variant="ghost" data-print-hide onclick={() => setDinner(null)}>Clear the week default</Button>
		{/if}
	</div>
	<p class="hint">
		{view.dinnerServings === null
			? 'Not set: each dinner recipe keeps its own servings.'
			: 'Every dinner recipe this week uses this number. Change a single day on its card.'}
	</p>
</div>

<div class="week">
	{#each view.days as day (day.date)}
		<PlanDay week={view.week} weekServings={view.dinnerServings} {day} today={day.date === today} recipes={data.recipes} {labels} {mover} {confirmRemove} />
	{/each}
</div>

{#if view.other.length}
	<section class="other" aria-labelledby="other-days">
		<h2 id="other-days">Other days in this plan</h2>
		<p class="hint">These days in {view.file} aren't in {title}. Edit the file to change them.</p>
		<ul>
			{#each view.other as day, d (`${d}-${day.date ?? day.name}`)}
				<li>
					<h3>{[day.name, day.date ? shortDate(day.date) : null].filter(Boolean).join(' ') || 'No day given'}</h3>
					{#each day.meals as meal, m (`${m}-${meal.label}`)}
						<p>
							<span class="label">{mealHeading(meal.label)}:</span>
							{#each meal.entries as entry, e (`${e}-${entry.path ?? entry.name}`)}
								{const amount = $derived(entryAmount(entry.kind, entry.quantity, entry.path ? (servingsOf.get(entry.path) ?? null) : null))}
								{#if e > 0},{/if}
								{#if entry.kind === 'recipe' && entry.found && entry.path}
									<a href={recipeUrl(entry.path)}>{entry.title}</a>
								{:else}
									{entry.title}
								{/if}
								{#if amount}<span class="amount">({amount})</span>{/if}
								{#if !entry.found}<span class="missing">(recipe not found)</span>{/if}
							{/each}
						</p>
					{/each}
				</li>
			{/each}
		</ul>
	</section>
{/if}

<MoveMealDialog controller={mover} {labels} />
<ConfirmDialog ask={confirmRemove} />

<style>
	.weeks {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-bottom: 1.25rem;
	}

	.dinner-week {
		display: grid;
		gap: 0.25rem;
		margin-bottom: 1.25rem;
	}

	.dinner-control {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		font-weight: 600;
	}

	.dinner-control :global(.dinner-servings) {
		width: 8.5rem;
	}

	.dinner-week .hint {
		font-size: 0.875rem;
	}

	.week {
		display: grid;
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
	}

	@media (min-width: 72rem) {
		.week {
			grid-template-columns: repeat(7, minmax(0, 1fr));
		}
	}

	@media (max-width: 40rem) {
		.week {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	.other {
		display: grid;
		gap: 0.5rem;
		margin-top: 2rem;
	}

	.hint,
	.amount {
		color: var(--ui-muted-foreground);
	}

	.other ul {
		display: grid;
		gap: 0.75rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.label {
		font-weight: 600;
	}

	.missing {
		color: var(--sous-warning);
		font-weight: 600;
	}
</style>
