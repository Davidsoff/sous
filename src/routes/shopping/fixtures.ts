import type { ShoppingRow } from '#lib/cooklang/shopping-list.ts';
import type { ShoppingView } from '#lib/server/services/shopping.ts';

export function row(name: string, extra: Partial<ShoppingRow> = {}): ShoppingRow {
	return {
		key: name.toLowerCase(),
		name,
		quantities: [],
		optionalQuantities: [],
		sources: [],
		optionalOnly: false,
		checked: false,
		pantry: null,
		names: [name.toLowerCase()],
		...extra
	};
}

export function shoppingView(extra: Partial<ShoppingView> = {}): ShoppingView {
	return {
		entries: [
			{
				index: 0,
				kind: 'recipe',
				path: 'Mains/Stew',
				label: 'Beef stew',
				quantity: { value: { kind: 'number', value: 6 }, unit: 'servings', scalable: true },
				found: true
			},
			{ index: 1, kind: 'menu', path: 'Plans/2026-W49.menu', label: '2026-W49', quantity: null, found: true },
			{
				index: 2,
				kind: 'item',
				path: null,
				label: 'milk',
				quantity: { value: { kind: 'number', value: 1 }, unit: 'l', scalable: true },
				found: true
			}
		],
		groups: [
			{
				name: 'Produce',
				rows: [
					row('Carrots', { checked: true, sources: ['Beef stew'], names: ['carrots', 'carrot'] }),
					row('Potatoes', {
						quantities: [{ value: { kind: 'number', value: 2 }, unit: 'kg', scalable: true }],
						sources: ['Beef stew'],
						pantry: '500 g'
					})
				]
			},
			{ name: 'Dairy', rows: [row('Milk', { sources: ['Added by hand'] })] }
		],
		atHome: [],
		missing: [],
		warnings: [],
		...extra
	};
}

export function pageData(view: ShoppingView = shoppingView()) {
	return {
		user: { name: 'Ada Lovelace', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: true, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
		view,
		aisles: ['Produce', 'Dairy', 'Bakery'],
		servings: { 'Mains/Stew': 4 }
	};
}

export function atHomeView(): ShoppingView {
	return shoppingView({
		atHome: [row('Rice', { sources: ['Risotto'], pantry: '1 kg' }), row('Salt', { sources: ['Beef stew', 'Risotto'], pantry: 'in stock' })]
	});
}
