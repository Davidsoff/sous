import type { PantrySubtraction } from '#lib/cooklang/household.ts';
import { layoutData } from '../test-layout-data';
import type { PageProps } from './$types';

type Data = PageProps['data'];

export function pageData(overrides: Partial<Data> = {}): Data {
	return {
		...layoutData({
			sync: { remote: true, lastSync: '2026-12-05T08:00:00.000Z', lastError: null, pendingChanges: 2, syncing: false }
		}),
		aisles: { text: '[Produce]\ntomato\n', categories: [{ name: 'Produce', items: [['tomato']] }], error: null },
		household: { settings: { pantrySubtraction: 'show', supermarkets: [], preferOrganic: false }, error: null },
		supermarkets: [
			{ id: 'albert-heijn', name: 'Albert Heijn', on: false },
			{ id: 'picnic', name: 'Picnic', on: false }
		],
		picnic: { state: 'disconnected', problem: null, blockedUntil: null },
		aiModel: null,
		recipeCount: 12,
		version: '1.2.3',
		...overrides
	};
}

export function pantryView(text: string, count: number) {
	return {
		pantry: { items: [], error: null },
		aisles: { text, categories: Array.from({ length: count }, (_, index) => ({ name: `Aisle ${String(index)}`, items: [] })), error: null }
	};
}

export function householdView(pantrySubtraction: PantrySubtraction) {
	return { household: { settings: { pantrySubtraction, supermarkets: [], preferOrganic: false }, error: null } };
}
