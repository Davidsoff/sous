import { render, screen, within } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import RecipeBody from './RecipeBody.svelte';
import { recordFollowedLinks } from '../../test/follow';

const agent = createAgent();

const recipe = parseRecipe(`---
servings: 2
---
Whisk @eggs{2} with @milk{250%ml} in a #bowl{} and a #Bowl{}.

== Bake ==

> Heat the oven first.

Add @?salt{}(a pinch), @-water{1%l} and @./Sauces/Pesto{2%tbsp}.
Bake for ~{20%minutes}.
`);

const followed = recordFollowedLinks();

function stepItems() {
	return screen.getAllByRole('listitem').filter((li) => li.classList.contains('step'));
}

test('an agent can read the ingredients and steps, and open a linked recipe', async () => {
	const view = render(RecipeBody, { recipe });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toEqual(['Pesto']);

	const ingredients = screen.getByRole('region', { name: 'Ingredients' });
	const rows = within(ingredients)
		.getAllByRole('listitem')
		.map((li) => li.textContent.replaceAll(/\s+/gv, ' ').trim());
	expect(rows).toEqual(['2 eggs', '250 ml milk', 'salt optional a pinch', '2 tbsp Pesto', 'bowl']);
	expect(within(ingredients).getByRole('heading', { level: 3, name: 'Cookware' })).toBeTruthy();

	const steps = screen.getByRole('region', { name: 'Steps' });
	expect(within(steps).getByRole('heading', { level: 3, name: 'Bake' })).toBeTruthy();
	const lists = within(steps).getAllByRole('list');
	expect(lists.map((l) => l.getAttribute('start'))).toEqual(['1', '2']);
	expect(screen.getByText('Heat the oven first.')).toBeTruthy();
	expect(stepItems().map((li) => li.querySelector('.number')?.textContent)).toEqual(['1', '2']);
	expect(stepItems().at(0)?.textContent).toContain('eggs (2)');
	expect(stepItems().at(0)?.textContent).toContain('milk (250 ml)');
	expect(document.querySelector('[data-timer]')?.textContent).toBe('20 min');

	const result = await agent.act({ steps: [{ ref: 'Pesto', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['/recipes/Sauces/Pesto']);

	await view.rerender({ factor: 2, units: 'imperial' });
	expect(within(ingredients).getByText('4')).toBeTruthy();
	const milk = within(ingredients).getAllByRole('listitem').at(1)?.textContent;
	expect(milk).toMatch(/cup/v);
	expect(milk).not.toMatch(/ml/v);
	expect(stepItems().at(0)?.textContent).toContain('eggs (4)');
	expect(stepItems().at(0)?.textContent).toMatch(/milk \(.*cup/v);
});

test('an agent reads that an empty recipe has nothing to list, with no control to use', () => {
	render(RecipeBody, { recipe: parseRecipe('') });

	expect(agent.snapshot().filter((entry) => !entry.offPage)).toEqual([]);
	expect(screen.getByText('No ingredients listed.')).toBeTruthy();
	expect(screen.getByText('No steps yet.')).toBeTruthy();
	expect(screen.queryByRole('heading', { name: 'Cookware' })).toBeNull();
});
