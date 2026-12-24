import type { PantrySubtraction } from '#lib/cooklang/household.ts';
import type { PageProps } from './$types';

type Data = PageProps['data'];

export function pageData(overrides: Partial<Data> = {}): Data {
	return {
		user: { name: 'Ada Lovelace', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: true, lastSync: '2026-12-05T08:00:00.000Z', lastError: null, pendingChanges: 2, syncing: false },
		currentWeeks: { weeks: [], error: null },
		today: '2026-12-24',
		aisles: { text: '[Produce]\ntomato\n', categories: [{ name: 'Produce', items: [['tomato']] }] },
		household: { settings: { pantrySubtraction: 'show' }, error: null },
		aiModel: null,
		recipeCount: 12,
		version: '1.2.3',
		...overrides
	};
}

export function pantryView(text: string, count: number) {
	return {
		pantry: { items: [], error: null },
		aisles: { text, categories: Array.from({ length: count }, (_, index) => ({ name: `Aisle ${String(index)}`, items: [] })) }
	};
}

export function householdView(pantrySubtraction: PantrySubtraction) {
	return { household: { settings: { pantrySubtraction }, error: null } };
}
