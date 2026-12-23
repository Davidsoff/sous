<!-- PROTOTYPE (sous-69f), variant A: the label for tonight opens the library. -->
<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import RecipeImage from '../components/RecipeImage.svelte';
	import { recipeUrl } from '../ui/api';
	import { cookUrl } from '../ui/links';
	import { shortDate } from '../ui/plan';
	import { dayCode, dishes, proto as prototype } from './days';

	const p = $derived(prototype());
	const day = $derived(p?.week.days.find((d) => d.date === p.today));
	const list = $derived(day ? dishes(day) : []);
	const main = $derived(list.find((d) => d.path));
</script>

{#if day && main?.path}
	{@const path = main.path}
	<section class="tonight" data-day={dayCode(day.date)} aria-label="Tonight">
		<div class="tonight-photo"><RecipeImage src={main.image} alt="" aspect="16 / 9" loading="eager" /></div>
		<div class="tonight-label">
			<p class="tonight-day"><span>{day.name}</span><span>{shortDate(day.date)}</span></p>
			<div class="tonight-text">
				<h2><a data-slot="dish" href={recipeUrl(path)}>{main.title}</a></h2>
				<p>
					Dinner for {day.dinner.servings}{#if list.length > 1}, with {list
							.filter((d) => d !== main)
							.map((d) => d.title)
							.join(' and ')}{/if}
				</p>
			</div>
			<Button data-variant="solid">
				{#snippet render({ props })}<a {...props} href={cookUrl(path, day.dinner.servings)}>Cook</a>{/snippet}
			</Button>
		</div>
	</section>
{/if}
