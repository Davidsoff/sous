import { render, screen, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import type { RecipeSummary } from '../cooklang/types';
import RecipeCard from './RecipeCard.svelte';

const base: RecipeSummary = {
	path: 'Mains/Pasta/Carbonara',
	name: 'Carbonara',
	folder: 'Mains/Pasta',
	title: 'Spaghetti carbonara',
	description: 'Silky, peppery and quick.',
	tags: ['quick', 'Italian', 'eggs', 'weeknight', 'pasta'],
	image: '/images/Mains/Pasta/Carbonara.jpg',
	servings: 2,
	totalTime: 95,
	course: null,
	cuisine: null,
	ingredients: [],
	hasErrors: false
};

describe('RecipeCard', () => {
	it('links the title to the recipe and shows its photo, time, folder and first tags', () => {
		const { container } = render(RecipeCard, { recipe: base });
		const link = screen.getByRole('link', { name: 'Spaghetti carbonara' });
		expect(link.getAttribute('href')).toBe('/recipes/Mains/Pasta/Carbonara');
		expect(link.hasAttribute('aria-describedby')).toBe(false);
		expect(screen.getByRole('heading', { level: 2, name: 'Spaghetti carbonara' })).toBeTruthy();
		expect(container.querySelector('img')?.getAttribute('src')).toBe('/images/Mains/Pasta/Carbonara.jpg');
		expect(container.querySelector('img')?.getAttribute('alt')).toBe('');
		expect(screen.getByText('Silky, peppery and quick.')).toBeTruthy();
		expect(screen.getByText('1 h 35 min')).toBeTruthy();
		expect(screen.getByText('Mains / Pasta')).toBeTruthy();
		const tags = within(screen.getByRole('list', { name: 'Tags' })).getAllByRole('listitem');
		expect(tags.map((tag) => tag.textContent)).toEqual(['quick', 'Italian', 'eggs', '+2']);
		expect(tags.at(3)?.getAttribute('aria-label')).toBe('2 more');
		expect(screen.queryByText('Has errors')).toBeNull();
	});

	it('leaves out what a recipe does not have', () => {
		const { container } = render(RecipeCard, {
			recipe: { ...base, folder: '', description: null, tags: ['one'], totalTime: null, image: null }
		});
		expect(container.querySelector('.meta')).toBeNull();
		expect(container.querySelector('.description')).toBeNull();
		expect(container.querySelector('[data-placeholder]')).not.toBeNull();
		expect(
			within(screen.getByRole('list', { name: 'Tags' }))
				.getAllByRole('listitem')
				.map((tag) => tag.textContent)
		).toEqual(['one']);
	});

	it('shows the time alone, and no tag list without tags', () => {
		render(RecipeCard, { recipe: { ...base, folder: '', tags: [], totalTime: 20 } });
		expect(screen.getByText('20 min')).toBeTruthy();
		expect(screen.queryByRole('list', { name: 'Tags' })).toBeNull();
	});

	it('warns about a recipe with parser errors and describes the link with it', () => {
		render(RecipeCard, { recipe: { ...base, hasErrors: true } });
		const warning = screen.getByText('Has errors');
		const link = screen.getByRole('link', { name: 'Spaghetti carbonara' });
		expect(link.getAttribute('aria-describedby')).toBe(warning.id);
		expect(warning.id).toBeTruthy();
	});
});
