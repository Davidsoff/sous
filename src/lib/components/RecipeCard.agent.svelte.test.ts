import { render, screen, within } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import type { RecipeSummary } from '../cooklang/types';
import RecipeCard from './RecipeCard.svelte';
import { recordFollowedLinks } from '../../test/follow';

const agent = createAgent();

const base: RecipeSummary = {
	path: 'Mains/Pasta/Carbonara',
	name: 'Carbonara',
	folder: 'Mains/Pasta',
	title: 'Spaghetti carbonara',
	description: 'Silky, peppery and quick.',
	tags: ['quick', 'Italian', 'eggs', 'weeknight', 'pasta'],
	image: '/images/Mains/Pasta/Carbonara.jpg',
	servings: 2,
	totalTime: null,
	course: null,
	cuisine: null,
	ingredients: [],
	hasErrors: false
};

const followed = recordFollowedLinks();

const tagTexts = () => {
	return within(screen.getByRole('list', { name: 'Tags' }))
		.getAllByRole('listitem')
		.map((tag) => tag.textContent);
};

test('an agent can read a recipe card and open the recipe', async () => {
	const { container } = render(RecipeCard, { recipe: base });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toEqual(['Spaghetti carbonara']);

	const link = screen.getByRole('link', { name: 'Spaghetti carbonara' });
	expect(link.hasAttribute('aria-describedby')).toBe(false);
	expect(screen.getByRole('heading', { level: 2, name: 'Spaghetti carbonara' })).toBeTruthy();
	expect(container.querySelector('img')?.getAttribute('src')).toBe('/images/Mains/Pasta/Carbonara.jpg');
	expect(container.querySelector('img')?.getAttribute('alt')).toBe('');
	expect(screen.getByText('Silky, peppery and quick.')).toBeTruthy();
	expect(container.querySelector('.meta')?.textContent.trim()).toBe('Mains / Pasta');
	expect(tagTexts()).toEqual(['quick', 'Italian', 'eggs', '+2']);
	expect(screen.getByText('+2').getAttribute('aria-label')).toBe('2 more');
	expect(screen.queryByText('Has errors')).toBeNull();

	const result = await agent.act({ steps: [{ ref: 'Spaghetti carbonara', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['/recipes/Mains/Pasta/Carbonara']);
});

test('an agent reads only what a recipe has, and its parser errors', async () => {
	const { container, rerender } = render(RecipeCard, {
		recipe: { ...base, folder: '', description: null, tags: ['one'], image: null }
	});
	expect(container.querySelector('.meta')).toBeNull();
	expect(container.querySelector('.description')).toBeNull();
	expect(container.querySelector('[data-placeholder]')).not.toBeNull();
	expect(tagTexts()).toEqual(['one']);

	await rerender({ recipe: { ...base, folder: '', tags: [], totalTime: 95 } });
	expect(container.querySelector('.meta')?.textContent.trim()).toBe('1 h 35 min');
	expect(screen.queryByRole('list', { name: 'Tags' })).toBeNull();

	await rerender({ recipe: { ...base, hasErrors: true } });
	const warning = screen.getByText('Has errors');
	expect(warning.id).toBeTruthy();
	expect(screen.getByRole('link', { name: 'Spaghetti carbonara' }).getAttribute('aria-describedby')).toBe(warning.id);
	expect(
		agent
			.snapshot()
			.filter((entry) => !entry.offPage)
			.map((entry) => entry.label)
	).toEqual(['Spaghetti carbonara']);
});
