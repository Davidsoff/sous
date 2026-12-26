import { expect, it } from 'vitest';
import { didKeepFill, forgetFill, nextPart, openedItems, openedParts, openFill, readFill } from './open-fill';

const links = [
	{ url: 'https://www.ah.nl/1', productIds: ['1', '2'] },
	{ url: 'https://www.ah.nl/2', productIds: ['3'] }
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
	expect(fill).toEqual({ links, opened: [], items: [{ ...milk, productId: '1' }] });
	expect([[], [2], [1], [2, 1]].map((opened) => nextPart({ links, opened }))).toEqual([1, 1, 2, null]);
});

it('gives the items and the names of the parts that the user opened', () => {
	const salt = { ...milk, key: 'salt' };
	const items = [
		{ ...milk, productId: '2' },
		{ ...salt, productId: '3' }
	];
	for (const [opened, expected, names] of [
		[[1], [milk], 'part 1'],
		[[2, 2], [salt], 'part 2'],
		[[2, 1], [milk, salt], 'parts 1 and 2']
	] as const) {
		const fill = { links, opened: [...opened], items };
		expect(openedItems(fill)).toEqual(expected);
		expect(openedParts(fill)).toBe(names);
	}
	expect(openedItems({ links, opened: [], items })).toEqual([]);
});

it('keeps an open fill until Sous forgets it, and says one time that it cannot read a value', () => {
	const storage = memoryStorage();
	const fill = { links, opened: [1], items: [{ ...milk, productId: '1' }] };
	const nothing = { fill: null, isDamaged: false };
	expect(readFill(storage, 'albert-heijn')).toEqual(nothing);
	expect(didKeepFill(storage, 'albert-heijn', fill)).toBe(true);
	expect(readFill(storage, 'albert-heijn')).toEqual({ fill, isDamaged: false });
	forgetFill(storage, 'albert-heijn');
	expect(readFill(storage, 'albert-heijn')).toEqual(nothing);

	const key = 'sous:open-fill:albert-heijn';
	for (const value of [
		'{',
		'null',
		'{"opened":[],"items":[]}',
		'{"links":[],"items":[]}',
		'{"links":[],"opened":[]}',
		'{"links":[{"productIds":["1"]},{"productCount":1}],"opened":[],"items":[]}'
	]) {
		storage().setItem(key, value);
		expect(readFill(storage, 'albert-heijn'), value).toEqual({ fill: null, isDamaged: true });
		expect(readFill(storage, 'albert-heijn'), value).toEqual(nothing);
	}
	expect(didKeepFill(blocked, 'albert-heijn', fill)).toBe(false);
	expect(readFill(blocked, 'albert-heijn')).toEqual(nothing);
	expect(() => {
		forgetFill(blocked, 'albert-heijn');
	}).not.toThrow();
});
