<!-- PROTOTYPE (sous-69f), variant B: the week stays next to every page. -->
<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import RecipeImage from '../components/RecipeImage.svelte';
	import type { WeekView } from '../server/services/plan';
	import { recipeUrl } from '../ui/api';
	import { cookUrl } from '../ui/links';
	import { planUrl } from '../ui/plan';
	import { dayCode, dishes } from './days';

	let { week, today }: { week: WeekView; today: string } = $props();
	const tonight = $derived(week.days.find((d) => d.date === today));
</script>

<aside class="rail" aria-label="This week">
	<ol>
		{#each week.days as day (day.date)}
			{@const list = dishes(day)}
			{@const first = list[0]}
			<li
				class="rail-day"
				data-day={dayCode(day.date)}
				data-today={day.date === today || undefined}
				data-past={day.date < today || undefined}
			>
				<a class="rail-block" data-slot="day" href={planUrl(week.week)} aria-label="{day.name}, open the week">
					<span class="rail-name">{dayCode(day.date)}</span><span class="rail-num">{Number(day.date.slice(8))}</span>
				</a>
				<div class="rail-label">
					{#each list as dish, index (index)}
						{#if dish.path}<a data-slot="dish" href={recipeUrl(dish.path)}>{dish.title}</a>{:else}<span>{dish.title}</span>{/if}
					{:else}<span class="rail-none">Nothing planned</span>{/each}
					{#if day.date === today && first?.path}
						{@const path = first.path}
						<Button data-variant="solid">
							{#snippet render({ props })}<a {...props} href={cookUrl(path, day.dinner.servings)}>
									Cook for {day.dinner.servings}
								</a>{/snippet}
						</Button>
					{/if}
				</div>
				{#if day.date === today && first?.image}<div class="rail-photo"><RecipeImage src={first.image} alt="" aspect="2 / 1" /></div>{/if}
			</li>
		{/each}
	</ol>
	{#if tonight}
		<p class="rail-tonight">
			<span>Tonight</span>
			{#each dishes(tonight) as dish, index (index)}{#if dish.path}<a data-slot="dish" href={recipeUrl(dish.path)}>
						{dish.title}
					</a>{/if}{/each}
		</p>
	{/if}
</aside>
