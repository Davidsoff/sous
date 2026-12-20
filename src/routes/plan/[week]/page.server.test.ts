import { expect, it } from 'vitest';
import { call, storeWith } from '../../test-route';
import { load } from './+page.server';
import type { PageData } from './$types';

it('loads the week, the recipes to choose from and today', async () => {
	const store = await storeWith({
		'Mains/Pasta.cook': '---\ntitle: Pasta\nservings: 2\ntags: [quick]\n---\nCook @spaghetti{200%g}.\n',
		'Plans/2026-W49.menu': '== Tuesday (2026-12-01) ==\n\nDinner: @./Mains/Pasta{4%servings}\n'
	});
	const data = (await call(load, { params: { week: '2026-W49' }, locals: { app: { store, config: { plansDir: 'Plans' } } } })) as PageData;
	expect(data.view.week).toBe('2026-W49');
	expect(data.view.days.at(1)!.meals.at(0)).toMatchObject({
		label: 'Dinner',
		entries: [{ path: 'Mains/Pasta', title: 'Pasta', found: true }]
	});
	expect(data.recipes).toEqual([
		{ path: 'Mains/Pasta', title: 'Pasta', folder: 'Mains', image: null, servings: 2, tags: ['quick'], ingredients: ['spaghetti'] }
	]);
	expect(data.today).toMatch(/^\d{4}-\d{2}-\d{2}$/v);
});
