import { expect, it } from 'vitest';
import { didKeepFill, forgetFill, nextPart, openFill, readFill } from './open-fill';

const links = [
	{ url: 'https://www.ah.nl/1', productCount: 25 },
	{ url: 'https://www.ah.nl/2', productCount: 1 }
];
const milk = { key: 'milk', quantities: ['2%l'], optionalQuantities: ['1%l'] };

function memoryStorage(): () => Storage {
	const values = new Map<string, string>();
	const storage = {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => values.set(key, value),
		removeItem: (key: string) => values.delete(key)
	};
	return () => storage as unknown as Storage;
}

function blocked(): Storage {
	throw new Error('Blocked');
}

it('has the selected items, and gives the first part that the user did not open', () => {
	const fill = openFill(links, [
		{ ...milk, productId: '1', packCount: 2 },
		{ ...milk, key: 'salt', productId: null, packCount: 1 }
	]);
	expect(fill).toEqual({ links, opened: [], items: [milk] });
	expect([[], [2], [1], [2, 1]].map((opened) => nextPart({ links, opened }))).toEqual([1, 1, 2, null]);
});

it('keeps an open fill until Sous forgets it, and gives nothing for a value or a storage that it cannot read', () => {
	const storage = memoryStorage();
	const fill = { links, opened: [1], items: [milk] };
	expect(readFill(storage, 'albert-heijn')).toBeNull();
	expect(didKeepFill(storage, 'albert-heijn', fill)).toBe(true);
	expect(readFill(storage, 'albert-heijn')).toEqual(fill);
	forgetFill(storage, 'albert-heijn');
	expect(readFill(storage, 'albert-heijn')).toBeNull();

	const key = 'sous:open-fill:albert-heijn';
	for (const value of ['{', 'null', '{"opened":[],"items":[]}', '{"links":[],"items":[]}', '{"links":[],"opened":[]}']) {
		storage().setItem(key, value);
		expect(readFill(storage, 'albert-heijn'), value).toBeNull();
	}
	expect(didKeepFill(blocked, 'albert-heijn', fill)).toBe(false);
	expect(readFill(blocked, 'albert-heijn')).toBeNull();
	expect(() => {
		forgetFill(blocked, 'albert-heijn');
	}).not.toThrow();
});
