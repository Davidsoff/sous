<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import RecipeImage from './RecipeImage.svelte';
	import WeekPlanProblem from './WeekPlanProblem.svelte';
	import { weekdayName } from '../cooklang/calendar';
	import { api, errorMessage } from '../ui/api';
	import { loadedWeeks } from '../ui/current-weeks.svelte';
	import { longDay, planUrl, shortDay, type CurrentWeeks } from '../ui/plan';
	import { createToday } from '../ui/today.svelte';
	import { railWeek, type RailPlace } from '../ui/week-rail';

	interface Props {
		currentWeeks: CurrentWeeks;
		// The date of the server. The rail uses the date of the browser as soon as it knows it.
		today: string;
		place: RailPlace;
	}

	let { currentWeeks, today: serverToday, place }: Props = $props();

	const today = createToday(() => serverToday);
	const loaded = loadedWeeks();
	const shown = $derived(loaded.latest(currentWeeks));
	const current = $derived(railWeek(shown.weeks, today.date));
	// The app stayed open since an earlier week, so the page data does not have the week of today.
	const isOutdated = $derived(current === null && shown.error === null);
	let loadError = $state<string | null>(null);
	let isLoading = false;
	const problem = $derived(shown.error ?? loadError);

	async function reloadWeeks() {
		// Not refreshSync(): if that fails, SvelteKit reloads the page, and an open editor loses its text.
		const pageWeeks = currentWeeks;
		loaded.replace(pageWeeks, await api<CurrentWeeks>('/api/plan'));
		loadError = current
			? null
			: `This device says that today is ${longDay(today.date)}, but the server is in a different week. Check both clocks.`;
	}

	async function loadWeek() {
		if (!isOutdated || isLoading) return;
		isLoading = true;
		try {
			await reloadWeeks();
		} catch (error) {
			loadError = errorMessage(error);
		}
		isLoading = false;
	}

	function load() {
		// eslint-disable-next-line @typescript-eslint/no-floating-promises -- loadWeek() shows its errors in the rail
		void loadWeek();
	}

	$effect(load);
</script>

<svelte:window ononline={load} />
<svelte:document onvisibilitychange={load} />

<aside class="week-rail" aria-label="This week" data-place={place} data-print-hide>
	{#if current}
		<ol>
			{#each current.days as day (day.date)}
				<li class="day" data-day={shortDay(day.date)} data-when={day.when} data-empty={day.dishes.length === 0 || undefined}>
					<Button>
						{#snippet render({ props })}
							<a {...props} class="date" href={planUrl(current.week)} aria-current={day.when === 'today' ? 'date' : undefined}>
								<span class="visually-hidden">
									{day.when === 'today' ? 'Today, ' : ''}{longDay(day.date)}, open the week menu
								</span>
								<span class="block" aria-hidden="true">
									<span class="name">{shortDay(day.date)}</span>
									<span class="number">{Number(day.date.slice(8))}</span>
								</span>
							</a>
						{/snippet}
					</Button>
					<div class="dishes">
						<div class="titles">
							{#each day.dishes as dish, index (index)}
								{#if dish.href}
									{@const { href } = dish}
									<Button>
										{#snippet render({ props })}
											<a {...props} class="dish" {href}>
												<span class="visually-hidden">Open</span>
												{dish.title}
												<span class="visually-hidden">on {weekdayName(day.date)}</span>
											</a>
										{/snippet}
									</Button>
								{:else}
									<span class="dish">{dish.title}</span>
								{/if}
							{:else}
								<span class="none">Nothing planned</span>
							{/each}
						</div>
						{#if day.when === 'today' && day.first}
							{@const { href, title, servings } = day.first}
							<Button data-variant="solid">
								{#snippet render({ props })}
									<a {...props} class="cook" {href}>
										{servings === null ? 'Cook' : `Cook for ${String(servings)}`}<span class="visually-hidden">: {title}</span>
									</a>
								{/snippet}
							</Button>
						{/if}
					</div>
					{#if day.when === 'today' && day.first?.image}
						<div class="photo"><RecipeImage src={day.first.image} alt="" aspect="2 / 1" loading="eager" /></div>
					{/if}
				</li>
			{/each}
		</ol>
	{:else if problem === null}
		<p class="none" role="status">Loading this week’s plan…</p>
	{:else}
		<WeekPlanProblem message={problem} />
	{/if}
</aside>

<style>
	ol {
		display: grid;
		gap: 0.375rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* One strip of label stock: the colored end has the date, the white part has the dishes. */
	.day {
		display: grid;
		grid-template-columns: 3.5rem minmax(0, 1fr);
		min-height: 3.5rem;
		border-radius: var(--sous-radius-label);
		background: var(--sous-label);
		color: var(--sous-label-text);
		font-family: var(--sous-font-display);
		font-stretch: var(--sous-heading-width);
	}

	.day[data-empty] {
		background: transparent;
		box-shadow: inset 0 0 0 1px var(--ui-border);
		color: var(--ui-foreground);
	}

	/* Reset web.css's button look: the date and the dishes are links on the label. */
	.date,
	.dish {
		height: auto;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-stretch: inherit;
		white-space: normal;
		text-align: start;
		user-select: auto;
	}

	.date {
		border-radius: var(--sous-radius-label) 0 0 var(--sous-radius-label);
		background: var(--sous-day);
		color: var(--sous-day-text);
		font-weight: var(--sous-title-weight);
	}

	.block {
		display: grid;
		justify-items: center;
		line-height: 1.05;
	}

	.number {
		font-size: 1.375rem;
	}

	.date:hover .block,
	a.dish:hover {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}

	.dishes,
	.titles {
		display: grid;
		align-content: center;
		justify-items: start;
	}

	.dishes {
		gap: 0.625rem;
		padding: 0.5rem 0.75rem;
		font-size: 1.0625rem;
		line-height: 1.15;
	}

	.titles {
		gap: 0.125rem;
	}

	.dish {
		min-width: 0;
		padding-block: 0.125rem;
		font-weight: var(--sous-label-weight);
		overflow-wrap: anywhere;
	}

	.dish:first-child {
		font-weight: var(--sous-heading-weight);
	}

	.none {
		color: var(--ui-muted-foreground);
		font-weight: var(--sous-label-weight);
	}

	.day[data-when='past'] .dishes {
		color: var(--sous-label-muted);
	}

	/* A label stays light in the dark theme, so the button on it stays black. */
	.cook {
		font-family: var(--ui-font-sans);
		font-stretch: normal;
		border-color: var(--sous-label-text);
		background: var(--sous-label-text);
		color: var(--sous-label);
	}

	.cook:hover {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}

	/* The ring of the dark theme is white, and a label is light in both themes. */
	.date:focus-visible {
		outline-color: currentcolor;
		outline-offset: -5px;
	}

	.dish:focus-visible,
	.cook:focus-visible {
		outline-color: var(--sous-label-text);
	}

	@media (width > 68rem) {
		.week-rail {
			position: sticky;
			top: 4.875rem;
			align-self: start;

			/* On a low window the rail scrolls. The margin keeps the focus rings inside the scroll area. */
			max-height: calc(100dvh - 5.25rem);
			margin: -0.375rem;
			padding: 0.375rem;
			overflow-y: auto;
		}

		.day[data-when='today'] .date {
			padding-block: 1.25rem;
		}

		.day[data-when='today'] .number {
			font-size: 2.25rem;
		}

		.day[data-when='today'] .dishes {
			padding: 0.875rem;
		}

		.day[data-when='today'] .dish:first-child {
			font-size: 1.625rem;
			line-height: 1.05;
		}

		/* The photo comes after the links in the markup, and it is on top of the label. */
		.photo {
			grid-column: 1 / -1;
			order: -1;
		}

		.photo :global(.recipe-image) {
			border-radius: var(--sous-radius-label) var(--sous-radius-label) 0 0;
		}
	}

	@media (width <= 68rem) {
		.week-rail[data-place='wide'],
		.photo {
			display: none;
		}

		/* A strip of the seven days, with the dishes of today below it. */
		ol {
			display: flex;
			flex-wrap: wrap;
			gap: 0.25rem;
		}

		.day {
			display: contents;
		}

		.date {
			flex: 1 1 0;
			min-height: 2.75rem;
			border-radius: var(--sous-radius-label);
		}

		.day[data-empty] .date {
			background: transparent;
			box-shadow: inset 0 0 0 1px var(--ui-border);
			color: var(--ui-muted-foreground);
		}

		.day[data-when='today'] .date {
			flex-grow: 1.9;
		}

		.day[data-when='today'] .block {
			grid-template-columns: auto auto;
			gap: 0.375rem;
			align-items: baseline;
			font-size: 1.625rem;
		}

		.day[data-when='today'] .number {
			font-size: inherit;
		}

		.dishes {
			flex: 1 0 100%;
			grid-template-columns: minmax(0, 1fr) auto;
			order: 1;
			align-items: center;
			padding: 0.625rem 0.75rem;
			border-radius: var(--sous-radius-label);
			background: var(--sous-label);
		}

		.day:not([data-when='today']) .dishes {
			display: none;
		}

		.day[data-empty] .dishes {
			background: transparent;
			box-shadow: inset 0 0 0 1px var(--ui-border);
		}

		.dish:first-child {
			font-size: 1.375rem;
		}
	}
</style>
