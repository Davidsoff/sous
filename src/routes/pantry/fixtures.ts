import type { PantryItem } from '#lib/cooklang/pantry.ts';
import type { PageProps } from './$types';

const q = (value: number, unit: string | null = null) => ({ value: { kind: 'number' as const, value }, unit, scalable: true });

export const pantryItems: PantryItem[] = [
	{ name: 'Milk', section: 'fridge', quantity: q(1, 'l'), low: null, expire: '04.12.2026', bought: '01.12.2026' },
	{ name: 'Butter', section: 'fridge', quantity: q(250, 'g'), low: null, expire: '2026-12-07', bought: null },
	{ name: 'Rice', section: 'cupboard', quantity: q(400, 'g'), low: q(500, 'g'), expire: null, bought: null }
];

export function pantryData(items: PantryItem[] = pantryItems, error: string | null = null): PageProps['data'] {
	return {
		user: { name: 'Ada', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: false, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
		currentWeeks: { weeks: [], error: null },
		pantry: { items, error },
		today: '2026-12-05'
	};
}
