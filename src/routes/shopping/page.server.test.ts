import { expect, it } from 'vitest';
import { call, storeWith } from '../test-route';
import { load } from './+page.server';
import type { PageData } from './$types';

it('loads the list, the aisles and the servings of listed recipes', async () => {
	const store = await storeWith({
		'Pasta.cook': '---\nservings: 2\n---\nCook @spaghetti{200%g}.\n',
		'Soup.cook': '---\nservings: 4\n---\nBoil @carrots{4}.\n',
		'.shopping-list': './Pasta{4%servings}\nmilk{1%l}\n',
		'config/aisle.conf': '[produce]\ncarrots\n\n[dairy]\nmilk\n'
	});
	const data = (await call(load, { locals: { app: { store } } })) as PageData;
	expect(data.aisles).toEqual(['produce', 'dairy']);
	expect(data.servings).toEqual({ Pasta: 2 });
	expect(data.view.entries.map((entry) => entry.label)).toEqual(['Pasta', 'milk']);
	expect(data.view.aisles.map((aisle) => aisle.name)).toEqual(['dairy', 'Other']);
});
