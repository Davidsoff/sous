import { beforeEach, describe, expect, it } from 'vitest';
import {
	daysUntilExpiry,
	displayName,
	findPantryItem,
	formatPantryDate,
	isDepleted,
	itemKey,
	parsePantry,
	parsePantryDate,
	serializePantry,
	type PantryItem
} from './pantry';
import { parseQuantity } from './quantity';

const config = `[freezer]
ice_cream = "1%L"
spinach = { bought = "05.05.2024", expire = "05.06.2024", quantity = "1%kg" }

[fridge]
milk = { expire = "10.05.2024", quantity = "2%L", low = "500%ml" }
cheese = { expire = "15.05.2024" }

[pantry]
olive_oil = { quantity = "1%L", low = "250%ml" }
salt = "1%kg"
`;

const item = (overrides: Partial<PantryItem>): PantryItem => {
	return {
		name: 'x',
		section: 'pantry',
		quantity: null,
		low: null,
		expire: null,
		bought: null,
		...overrides
	};
};

describe('parsePantry', () => {
	let items: PantryItem[];
	beforeEach(() => {
		items = parsePantry(config);
	});

	it('reads simple and detailed items', () => {
		expect(items.map((index) => [index.section, index.name])).toEqual([
			['freezer', 'ice cream'],
			['freezer', 'spinach'],
			['fridge', 'milk'],
			['fridge', 'cheese'],
			['pantry', 'olive oil'],
			['pantry', 'salt']
		]);
		expect(items.at(0)!.quantity).toEqual(parseQuantity('1%L'));
		expect(items[1]).toMatchObject({ bought: '05.05.2024', expire: '05.06.2024' });
		expect(items.at(2)!.low).toEqual(parseQuantity('500%ml'));
		expect(items.at(3)!.quantity).toBeNull();
	});

	it('reads empty text and skips non-table values', () => {
		expect(parsePantry('  ')).toEqual([]);
		expect(parsePantry('stray = "1"\n[a]\nx = 5\ny = "2%kg"')).toEqual([
			item({ name: 'y', section: 'a', quantity: parseQuantity('2%kg') })
		]);
	});

	it('reads TOML dates', () => {
		const dated = parsePantry('[fridge]\nmilk = { expire = 2024-05-10 }').at(0)!;
		expect(dated.expire).toBe('2024-05-10');
		const timed = parsePantry('[fridge]\nmilk = { expire = 2024-05-10T23:30:00-05:00 }').at(0)!;
		expect(timed.expire).toBe('2024-05-10');
	});
});

describe('serializePantry', () => {
	it('round trips', () => {
		const items = parsePantry(config);
		expect(parsePantry(serializePantry(items))).toEqual(items);
	});

	it('writes simple items as strings', () => {
		const text = serializePantry([item({ name: 'olive oil', quantity: parseQuantity('1%l') })]);
		expect(text).toContain('olive_oil = "1%l"');
	});

	it('writes detailed items as tables', () => {
		const text = serializePantry([item({ name: 'milk', expire: '01.01.2025' })]);
		expect(parsePantry(text)[0]).toMatchObject({ name: 'milk', expire: '01.01.2025', quantity: null });
	});
});

describe('names', () => {
	it('maps between keys and display names', () => {
		expect(displayName('olive_oil')).toBe('olive oil');
		expect(itemKey(' olive  oil ')).toBe('olive_oil');
	});

	it('finds items loosely', () => {
		const items = parsePantry(config);
		expect(findPantryItem(items, 'Olive Oil')?.section).toBe('pantry');
		expect(findPantryItem(items, 'olive_oil')?.name).toBe('olive oil');
		expect(findPantryItem(items, 'saffron')).toBeNull();
	});
});

const isDepletedAt = (quantity: string | null, low: string | null = null) =>
	isDepleted(item({ quantity: parseQuantity(quantity), low: parseQuantity(low) }));

describe('isDepleted', () => {
	it('is depleted at or below the low mark', () => {
		expect(isDepletedAt('200%ml', '250%ml')).toBe(true);
		expect(isDepletedAt('250%ml', '250%ml')).toBe(true);
		expect(isDepletedAt('1%l', '250%ml')).toBe(false);
	});
	it('is depleted at zero', () => {
		expect(isDepletedAt('0%kg')).toBe(true);
	});
	it('compares unknown units by name', () => {
		expect(isDepletedAt('2%cans', '2%Cans')).toBe(true);
		expect(isDepletedAt('2%cans', '1%jar')).toBe(false);
		expect(isDepletedAt('1%jar', '2%cans')).toBe(false);
	});
	it('is not depleted without enough information', () => {
		expect(isDepletedAt('2%kg')).toBe(false);
		expect(isDepletedAt(null, '2%kg')).toBe(false);
		expect(isDepletedAt('some', '1')).toBe(false);
		expect(isDepletedAt('1%kg', '1%l')).toBe(false);
	});
});

describe('dates', () => {
	it('reads dotted and ISO dates', () => {
		expect(parsePantryDate('05.06.2024')?.toISOString()).toBe('2024-06-05T00:00:00.000Z');
		expect(parsePantryDate('2024-06-05')?.toISOString()).toBe('2024-06-05T00:00:00.000Z');
		expect(parsePantryDate('5.6.2024')?.toISOString()).toBe('2024-06-05T00:00:00.000Z');
		expect(parsePantryDate('June 5')).toBeNull();
		expect(parsePantryDate(' 5.6.2024 ')?.toISOString()).toBe('2024-06-05T00:00:00.000Z');
		for (const date of ['5.6.2024x', 'x5.6.2024', 'x2024-06-05']) expect(parsePantryDate(date), date).toBeNull();
		expect(parsePantryDate('29.02.2028')?.toISOString()).toBe('2028-02-29T00:00:00.000Z');
		for (const date of ['31.02.2026', '29.02.2027', '1.13.2026', '0.1.2026', '2026-02-31', '2026-13-01', '2026-00-10'])
			expect(parsePantryDate(date), date).toBeNull();
		const february = new Date(Date.UTC(2026, 1, 1));
		expect(daysUntilExpiry(item({ expire: '31.02.2026' }), february)).toBeNull();
		expect(parsePantryDate(null)).toBeNull();
	});

	it('writes dotted dates', () => {
		const date = new Date(Date.UTC(2024, 0, 9));
		expect(formatPantryDate(date)).toBe('09.01.2024');
	});

	it('counts days until expiry', () => {
		const today = new Date(Date.UTC(2024, 5, 1, 15));
		expect(daysUntilExpiry(item({ expire: '05.06.2024' }), today)).toBe(4);
		expect(daysUntilExpiry(item({ expire: '30.05.2024' }), today)).toBe(-2);
		expect(daysUntilExpiry(item({}), today)).toBeNull();
	});
});

describe('serializePantry layout', () => {
	it('writes inline tables and quotes odd keys', () => {
		const text = serializePantry([
			item({ name: 'olive oil', section: 'pantry', quantity: parseQuantity('1%l'), low: parseQuantity('250%ml') }),
			item({ name: 'crème fraîche', section: 'fridge door', bought: '01.01.2025' })
		]);
		expect(text).toBe(
			'[pantry]\nolive_oil = { quantity = "1%l", low = "250%ml" }\n\n["fridge door"]\n"crème_fraîche" = { bought = "01.01.2025" }\n'
		);
		expect(parsePantry(text).map((index) => index.name)).toEqual(['olive oil', 'crème fraîche']);
	});
});

describe('pantry values of other types', () => {
	it('reads numbers as text and keeps arrays and tables as JSON', () => {
		const items = parsePantry('[a]\nx = { quantity = 2, low = true }\ny = { quantity = [1, 2] }\nz = { quantity = { n = 1 } }');
		expect(items.at(0)!.quantity).toEqual(parseQuantity('2'));
		expect(items.at(0)!.low).toEqual(parseQuantity('true'));
		expect(items.at(1)!.quantity).toEqual(parseQuantity('[1,2]'));
		expect(items.at(2)!.quantity).toEqual(parseQuantity('{"n":1}'));
	});
});
