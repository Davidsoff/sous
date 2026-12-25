import type { AisleGroup, ShoppingItem, ShoppingView } from '#lib/cooklang/shopping-view.ts';
import { layoutData } from '../test-layout-data';
import { shoppingItem } from '../../test/fixtures/shopping-item';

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
		aisles: [
			{
				name: 'Produce',
				items: [
					shoppingItem('Carrots', { checked: true, sources: ['Beef stew'] }),
					shoppingItem('Potatoes', {
						quantities: [{ value: { kind: 'number', value: 2 }, unit: 'kg', scalable: true }],
						sources: ['Beef stew'],
						pantry: '500 g'
					})
				]
			},
			{ name: 'Dairy', items: [shoppingItem('Milk', { loose: true })] }
		],
		atHome: [],
		inBasket: [],
		missing: [],
		warnings: [],
		...extra
	};
}

export function pageData(view: ShoppingView = shoppingView()) {
	return {
		...layoutData({ today: '2026-12-22' }),
		view,
		aisles: ['Produce', 'Dairy', 'Bakery'],
		servings: new Map([['Mains/Stew', 4]]),
		supermarkets: [{ id: 'albert-heijn' as const, name: 'Albert Heijn', on: true, hasReview: true }],
		supermarketNames: new Map([['albert-heijn', 'Albert Heijn']])
	};
}

// Potatoes for the stew, and more potatoes that the user typed.
export function partlyLooseView(): ShoppingView {
	const view = shoppingView();
	const [produce] = view.aisles as [AisleGroup];
	const [, potatoes] = produce.items as [ShoppingItem, ShoppingItem];
	produce.items[1] = { ...potatoes, loose: true };
	return view;
}

export function atHomeView(): ShoppingView {
	return shoppingView({
		atHome: [
			shoppingItem('Rice', { sources: ['Risotto'], pantry: '1 kg' }),
			shoppingItem('Salt', { sources: ['Beef stew', 'Risotto'], pantry: 'in stock' })
		]
	});
}
