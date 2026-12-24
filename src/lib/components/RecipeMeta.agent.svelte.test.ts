import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import RecipeMeta from './RecipeMeta.svelte';
import { recordFollowedLinks } from '../../test/follow';

const agent = createAgent();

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

const followed = recordFollowedLinks();

function facts() {
	return [...document.querySelectorAll('.fact')].map((f) => f.textContent.trim().replaceAll(/\s+/gv, ' '));
}

test('an agent reads the scaled servings, times and tags, and follows the source link', async () => {
	const view = render(RecipeMeta, { recipe, factor: 3 });

	const entries = agent.snapshot().filter((entry) => !entry.offPage);
	expect(entries.map((entry) => entry.label)).toEqual(['Hot Thai Kitchen']);
	expect(facts()).toEqual(['Servings 6', 'Prep 20 min', 'Cook 15 min', 'Total 35 min', 'Course Main', 'Cuisine Thai', 'Author Ada']);
	const link = screen.getByRole('link', { name: 'Hot Thai Kitchen' });
	expect(link.getAttribute('rel')).toBe('noopener noreferrer external');
	expect(link.getAttribute('target')).toBe('_blank');
	expect(screen.getByRole('list', { name: 'Tags' }).textContent).toContain('noodles');
	expect(screen.queryByRole('note')).toBeNull();

	const result = await agent.act({ steps: [{ ref: 'Hot Thai Kitchen', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['https://example.com/pad-thai']);

	await view.rerender({ showServings: false });
	expect(facts()[0]).toBe('Prep 20 min');
});

test('an agent reads a source without a web address as text, and the parser warnings', async () => {
	const view = render(RecipeMeta, { recipe: parseRecipe('---\nsource: Grandma\n---\nStir.\n') });
	expect(screen.getByText(/Grandma/v)).toBeTruthy();
	expect(screen.queryByRole('link')).toBeNull();
	expect(document.querySelector('dl')).toBeNull();

	await view.rerender({ recipe: { ...parseRecipe('Stir.\n'), warnings: ['Unknown unit "glugs"'] } });
	const note = screen.getByRole('note', { name: 'Some lines of this recipe couldn’t be read' });
	expect(note.textContent).toContain('Unknown unit "glugs"');
	expect(screen.queryByText(/Source/v)).toBeNull();
	expect(agent.snapshot().filter((entry) => !entry.offPage)).toEqual([]);
});
