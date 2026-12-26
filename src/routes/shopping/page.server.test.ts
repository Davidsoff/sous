import { expect, it } from 'vitest';
import { call, storeWith } from '../test-route';
import { load } from './+page.server';
import type { PageData } from './$types';

it('loads the list, the aisles, the servings of listed recipes and the supermarkets that are on', async () => {
	const store = await storeWith({
		'Pasta.cook': '---\nservings: 2\n---\nCook @spaghetti{200%g}.\n',
		'Soup.cook': '---\nservings: 4\n---\nBoil @carrots{4}.\n',
		'__proto__.cook': '---\nservings: 3\n---\nStir @rice{1%kg}.\n',
		'.shopping-list': './Pasta{4%servings}\n./__proto__\nmilk{1%l}\n',
		'config/aisle.conf': '[produce]\ncarrots\n\n[dairy]\nmilk\n',
		'config/sous.toml': 'supermarkets = ["albert-heijn", "picnic"]\n'
	});
	const data = (await call(load, { locals: { app: { store } } })) as PageData;
	expect(data.aisles).toEqual(['produce', 'dairy']);
	expect(data.supermarkets).toEqual([
		{ id: 'albert-heijn', name: 'Albert Heijn', on: true },
		{ id: 'picnic', name: 'Picnic', on: true }
	]);
	expect(data.servings).toEqual(
		new Map([
			['Pasta', 2],
			['__proto__', 3]
		])
	);
	expect(data.view.entries.map((entry) => entry.label)).toEqual(['Pasta', '__proto__', 'milk']);
	expect(data.view.aisles.map((aisle) => aisle.name)).toEqual(['dairy', 'Other']);
});

it('gives no servings to a menu on the list that has the path of a recipe, and no supermarket that is off', async () => {
	const store = await storeWith({
		'Party.menu.cook': '---\nservings: 6\n---\nMix @punch{1%l}.\n',
		'.shopping-list': './Party.menu\n'
	});
	const data = (await call(load, { locals: { app: { store } } })) as PageData;
	expect(data.view.entries.map((entry) => [entry.kind, entry.path])).toEqual([['menu', 'Party.menu']]);
	expect(data.servings).toEqual(new Map());
	expect(data.supermarkets).toEqual([]);
	expect(data.supermarketNames).toEqual(
		new Map([
			['albert-heijn', 'Albert Heijn'],
			['picnic', 'Picnic']
		])
	);
});
