import { render, screen, within } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { parseRecipe } from '../server/cooklang/parse';
import { stepPieces } from '../ui/recipe-view';
import RecipeBody from './RecipeBody.svelte';
import StepText from './StepText.svelte';

const recipe = parseRecipe(`---
servings: 2
---
Whisk @eggs{2} with @milk{250%ml} in a #bowl{} and a #Bowl{}.

== Bake ==

> Heat the oven first.

Add @?salt{}(a pinch), @-water{1%l} and @./Sauces/Pesto{2%tbsp}.
Bake for ~{20%minutes}.
`);

function stepItems() {
	return screen.getAllByRole('listitem').filter((li) => li.classList.contains('step'));
}

describe('RecipeBody', () => {
	it('lists ingredients, cookware and numbered steps with sections and notes', () => {
		render(RecipeBody, { recipe });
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
	});

	it('links referenced recipes', () => {
		render(RecipeBody, { recipe });
		expect(screen.getByRole('link', { name: 'Pesto' }).getAttribute('href')).toBe('/recipes/Sauces/Pesto');
	});

	it('scales and converts amounts in the list and in the steps', () => {
		render(RecipeBody, { recipe, factor: 2, units: 'imperial' });
		const ingredients = screen.getByRole('region', { name: 'Ingredients' });
		expect(within(ingredients).getByText('4')).toBeTruthy();
		const milk = within(ingredients).getAllByRole('listitem').at(1)?.textContent;
		expect(milk).toMatch(/cup/v);
		expect(milk).not.toMatch(/ml/v);
		expect(stepItems().at(0)?.textContent).toContain('eggs (4)');
		expect(stepItems().at(0)?.textContent).toMatch(/milk \(.*cup/v);
	});

	it('makes timers stand out', () => {
		render(RecipeBody, { recipe });
		const timer = document.querySelector('[data-timer]');
		expect(timer?.textContent).toBe('20 min');
	});

	it('says when there is nothing to list', () => {
		render(RecipeBody, { recipe: parseRecipe('') });
		expect(screen.getByText('No ingredients listed.')).toBeTruthy();
		expect(screen.getByText('No steps yet.')).toBeTruthy();
		expect(screen.queryByRole('heading', { name: 'Cookware' })).toBeNull();
	});
});

describe('StepText', () => {
	it('lets the caller render timers', () => {
		const step = recipe.sections.at(1)?.content.find((c) => c.type === 'step' && c.step.items.some((index) => index.type === 'timer'));
		if (step?.type !== 'step') throw new Error('no timer step');
		const timer = createRawSnippet((piece: () => { label: string }) => ({ render: () => `<b class="mine">${piece().label}</b>` }));
		render(StepText, { pieces: stepPieces(recipe, step.step, 1, 'original'), timer });
		expect(document.querySelector('.mine')?.textContent).toBe('20 min');
		expect(document.querySelector('[data-timer]')).toBeNull();
	});
});
