import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import type { RecipeSummary } from '../cooklang/types';
import RecipeLabel from './RecipeLabel.svelte';
import { recordFollowedLinks } from '../../test/follow';

const agent = createAgent();
const followed = recordFollowedLinks();

const bare: RecipeSummary = {
	path: 'Mains/Pasta/Carbonara',
	name: 'Carbonara',
	folder: 'Mains/Pasta',
	title: 'Spaghetti carbonara',
	description: null,
	tags: [],
	image: null,
	servings: null,
	yield: [],
	totalTime: null,
	course: null,
	cuisine: null,
	ingredients: [],
	hasErrors: false
};

test('an agent can open a recipe by its name, and the label shows only what the recipe has', async () => {
	const { container, rerender } = render(RecipeLabel, { recipe: bare, planned: [] });

	const entries = agent.snapshot().filter((entry) => !entry.offPage);
	expect(entries.map((entry) => entry.label)).toEqual(['Spaghetti carbonara']);
	expect(container.textContent.trim()).toBe('Spaghetti carbonara');
	expect(container.querySelector('.recipe-image')).toBeNull();
	expect(screen.getByRole('link').hasAttribute('aria-describedby')).toBe(false);

	const result = await agent.act({ steps: [{ ref: 'Spaghetti carbonara', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['/recipes/Mains/Pasta/Carbonara']);

	await rerender({
		recipe: { ...bare, image: '/images/Mains/Pasta/Carbonara.jpg', totalTime: 95, hasErrors: true },
		planned: ['2026-12-24', '2026-12-25']
	});
	expect(container.querySelector('img')?.getAttribute('src')).toBe('/images/Mains/Pasta/Carbonara.jpg');
	expect(container.querySelector('img')?.getAttribute('alt')).toBe('');
	const description = 'Planned for Thursday 24 December Planned for Friday 25 December 1 h 35 min Has errors';
	expect(screen.getByRole('link', { name: 'Spaghetti carbonara', description })).toBeTruthy();
});
