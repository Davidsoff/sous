import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { parseRecipe } from '../server/cooklang/parse';
import RecipeMeta from './RecipeMeta.svelte';

const recipe = parseRecipe(`---
title: Pad Thai
servings: 2
prep time: 20 minutes
cook time: 15 minutes
course: Main
cuisine: Thai
author: Ada
source: { name: Hot Thai Kitchen, url: https://example.com/pad-thai }
tags: [noodles, quick]
---
Fry @noodles{200%g}.
`);

function facts() {
	return [...document.querySelectorAll('.fact')].map((f) => f.textContent.trim().replaceAll(/\s+/gv, ' '));
}

describe('RecipeMeta', () => {
	it('shows servings, times, course, cuisine, author, source and tags', () => {
		render(RecipeMeta, { recipe });
		expect(facts()).toEqual(['Servings 2', 'Prep 20 min', 'Cook 15 min', 'Total 35 min', 'Course Main', 'Cuisine Thai', 'Author Ada']);
		const link = screen.getByRole('link', { name: 'Hot Thai Kitchen' });
		expect(link.getAttribute('href')).toBe('https://example.com/pad-thai');
		expect(link.getAttribute('rel')).toContain('noopener');
		expect(screen.getByRole('list', { name: 'Tags' }).textContent).toContain('noodles');
		expect(screen.queryByRole('note')).toBeNull();
	});

	it('scales servings or leaves them out', () => {
		render(RecipeMeta, { recipe, factor: 3 });
		expect(facts()[0]).toBe('Servings 6');
	});

	it('can leave servings to the page', () => {
		render(RecipeMeta, { recipe, showServings: false });
		expect(facts()[0]).toBe('Prep 20 min');
	});

	it('shows a source without a web address as text', () => {
		render(RecipeMeta, { recipe: parseRecipe('---\nsource: Grandma\n---\nStir.\n') });
		expect(screen.getByText(/Grandma/v)).toBeTruthy();
		expect(screen.queryByRole('link')).toBeNull();
		expect(document.querySelector('dl')).toBeNull();
	});

	it('puts parser warnings in a callout', () => {
		render(RecipeMeta, { recipe: { ...recipe, warnings: ['Unknown unit "glugs"'] } });
		const note = screen.getByRole('note', { name: 'Problems in this recipe' });
		expect(note.textContent).toContain('Unknown unit "glugs"');
	});
});
