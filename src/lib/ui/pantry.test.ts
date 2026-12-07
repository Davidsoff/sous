import { describe, expect, it } from 'vitest';
import type { PantryItem } from '../cooklang/pantry';
import type { Quantity } from '../cooklang/types';
import {
	actionLabel,
	displayDate,
	EXPIRING_DAYS,
	expiryBadge,
	formProblem,
	groupPantry,
	isoDate,
	itemId,
	pantryBadges,
	pantryBody,
	pantryDate,
	pantryDetails,
	pantryForm,
	sectionNames
} from './pantry';

const q = (value: number, unit: string | null = null): Quantity => ({ value: { kind: 'number', value }, unit, scalable: true });

function item(name: string, section: string, extra: Partial<PantryItem> = {}): PantryItem {
	return { name, section, quantity: null, low: null, expire: null, bought: null, ...extra };
}

const today = new Date(Date.UTC(2026, 11, 5, 18));

describe('itemId', () => {
	it('keys an item by its section and normalised name', () => {
		expect(itemId(item(' Olive_Oil ', ' cupboard '))).toBe('cupboard\nolive oil');
		expect(itemId(item('olive oil', 'cupboard'))).toBe(itemId(item('Olive Oil', 'cupboard')));
		expect(itemId(item('milk', 'fridge'))).not.toBe(itemId(item('milk', 'freezer')));
	});
});

describe('sectionNames', () => {
	it('lists each section once, in file order', () => {
		expect(sectionNames([item('a', 'fridge'), item('b', 'cupboard'), item('c', 'fridge')])).toEqual(['fridge', 'cupboard']);
		expect(sectionNames([])).toEqual([]);
	});
});

describe('groupPantry', () => {
	const items = [item('Milk', 'fridge'), item('Rice', 'cupboard'), item('Butter', 'fridge'), item('Peas', 'freezer')];

	it('groups items by section in file order', () => {
		expect(groupPantry(items, '')).toEqual([
			{ name: 'fridge', items: [items[0], items[2]] },
			{ name: 'cupboard', items: [items[1]] },
			{ name: 'freezer', items: [items[3]] }
		]);
	});

	it('filters by item name, ignoring case and spaces around the query', () => {
		expect(groupPantry(items, '  bUT ')).toEqual([{ name: 'fridge', items: [items[2]] }]);
	});

	it('keeps a whole section whose name matches', () => {
		expect(groupPantry(items, 'Fridge')).toEqual([{ name: 'fridge', items: [items[0], items[2]] }]);
	});

	it('returns nothing when nothing matches', () => {
		expect(groupPantry(items, 'cheese')).toEqual([]);
	});
});

describe('expiryBadge', () => {
	it('flags expired and soon-expiring items', () => {
		expect(expiryBadge(null)).toBeNull();
		expect(expiryBadge(EXPIRING_DAYS + 1)).toBeNull();
		expect(expiryBadge(3)).toEqual({ tone: 'warning', text: 'Expires in 3 days' });
		expect(expiryBadge(2)).toEqual({ tone: 'warning', text: 'Expires in 2 days' });
		expect(expiryBadge(1)).toEqual({ tone: 'warning', text: 'Expires tomorrow' });
		expect(expiryBadge(0)).toEqual({ tone: 'warning', text: 'Expires today' });
		expect(expiryBadge(-1)).toEqual({ tone: 'danger', text: 'Expired' });
	});
});

describe('pantryBadges', () => {
	it('has no badges for a fresh, well stocked item', () => {
		const rice = item('Rice', 'cupboard', { quantity: q(2, 'kg'), low: q(500, 'g'), expire: '2027-01-01' });
		expect(pantryBadges(rice, today)).toEqual([]);
	});

	it('shows expiry before low stock', () => {
		const milk = item('Milk', 'fridge', { quantity: q(0, 'l'), expire: '04.12.2026' });
		expect(pantryBadges(milk, today)).toEqual([
			{ tone: 'danger', text: 'Expired' },
			{ tone: 'warning', text: 'Running low' }
		]);
	});

	it('flags an item at its low threshold', () => {
		const rice = item('Rice', 'cupboard', { quantity: q(500, 'g'), low: q(0.5, 'kg') });
		expect(pantryBadges(rice, today)).toEqual([{ tone: 'warning', text: 'Running low' }]);
		expect(pantryBadges(item('Rice', 'cupboard', { expire: '2026-12-08' }), today)).toEqual([
			{ tone: 'warning', text: 'Expires in 3 days' }
		]);
	});
});

describe('dates', () => {
	it('shows pantry dates in words', () => {
		expect(displayDate(null)).toBeNull();
		expect(displayDate('')).toBeNull();
		expect(displayDate('05.12.2026')).toBe('5 Dec 2026');
		expect(displayDate('2026-01-31')).toBe('31 Jan 2026');
		expect(displayDate('soon')).toBe('soon');
	});

	it('converts between pantry dates and ISO dates', () => {
		expect(isoDate('5.1.2026')).toBe('2026-01-05');
		expect(isoDate('2026-01-05')).toBe('2026-01-05');
		expect(isoDate('soon')).toBeNull();
		expect(isoDate(null)).toBeNull();
		expect(pantryDate('2026-01-05')).toBe('05.01.2026');
		expect(pantryDate(null)).toBeNull();
	});
});

describe('pantryDetails', () => {
	it('lists the threshold and dates that are set', () => {
		expect(pantryDetails(item('Rice', 'cupboard'))).toEqual([]);
		const rice = item('Rice', 'cupboard', { low: q(1, 'kg'), expire: '2027-01-02', bought: '01.12.2026' });
		expect(pantryDetails(rice)).toEqual(['Low at 1 kg', 'Expires 2 Jan 2027', 'Bought 1 Dec 2026']);
	});
});

describe('pantryForm', () => {
	it('starts empty for a new item, in the given section', () => {
		expect(pantryForm(null)).toEqual({ name: '', section: '', quantity: '', low: '', expire: null, bought: null });
		expect(pantryForm(null, 'fridge').section).toBe('fridge');
	});

	it('fills in an existing item the way someone would type it', () => {
		const rice = item('Rice', 'cupboard', { quantity: q(2, 'kg'), low: q(500, 'g'), expire: '05.01.2027', bought: '2026-12-01' });
		expect(pantryForm(rice, 'fridge')).toEqual({
			name: 'Rice',
			section: 'cupboard',
			quantity: '2 kg',
			low: '500 g',
			expire: '2027-01-05',
			bought: '2026-12-01'
		});
	});
});

function amount(text: string) {
	return pantryBody({ name: 'Rice', section: 'cupboard', quantity: text, low: '', expire: null, bought: null }).quantity;
}

describe('typed amounts', () => {
	it('reads amounts the way people type them', () => {
		expect(amount('')).toBeNull();
		expect(amount(' '.repeat(3))).toBeNull();
		expect(amount('2')).toBe('2');
		expect(amount(' 2   kg ')).toBe('2%kg');
		expect(amount('500g')).toBe('500%g');
		expect(amount('1/2 kg')).toBe('0.5%kg');
		expect(amount('1 1/2 cups')).toBe('1.5%cups');
		expect(amount('1,5 l')).toBe('1.5%l');
		expect(amount('2-3 tins')).toBe('2-3%tins');
		expect(amount('2 % kg')).toBe('2%kg');
	});

	it('keeps words and amounts it can’t read as they are', () => {
		expect(amount('a little')).toBe('a little');
		expect(amount('1/0 kg')).toBe('1/0 kg');
	});
});

describe('pantryBody', () => {
	it('turns typed amounts into Cooklang and dates into the CookCLI format', () => {
		expect(
			pantryBody({ name: ' Rice ', section: ' cupboard ', quantity: '2 kg', low: ' 1/2 kg', expire: '2027-01-05', bought: null })
		).toEqual({
			name: 'Rice',
			section: 'cupboard',
			quantity: '2%kg',
			low: '0.5%kg',
			expire: '05.01.2027',
			bought: null
		});
	});

	it('leaves blank amounts out and keeps words', () => {
		expect(pantryBody({ name: 'Salt', section: 'spices', quantity: '  ', low: '', expire: null, bought: '2026-12-01' })).toEqual({
			name: 'Salt',
			section: 'spices',
			quantity: null,
			low: null,
			expire: null,
			bought: '01.12.2026'
		});
		expect(pantryBody({ name: 'Salt', section: 'spices', quantity: 'a little', low: '', expire: null, bought: null }).quantity).toBe(
			'a little'
		);
	});
});

describe('formProblem', () => {
	const ok = { name: 'Rice', section: 'cupboard', quantity: '2 kg', low: '', expire: null, bought: null };

	it('accepts a named item in a section', () => {
		expect(formProblem(ok)).toBeNull();
	});

	it('asks for a name and a section', () => {
		expect(formProblem({ ...ok, name: '  ' })).toBe('Name the item.');
		expect(formProblem({ ...ok, section: ' ' })).toBe('Pick a section or type a new one.');
	});

	it('refuses braces in amounts', () => {
		expect(formProblem({ ...ok, quantity: '2{kg' })).toBe('Amounts can’t contain { or }.');
		expect(formProblem({ ...ok, low: '1}' })).toBe('Amounts can’t contain { or }.');
	});
});

describe('actionLabel', () => {
	it('names the row by item, adding the section when the name repeats', () => {
		const milk = item('Milk', 'fridge');
		const frozen = item('milk', 'freezer');
		const rice = item('Rice', 'cupboard');
		const items = [milk, frozen, rice];
		expect(actionLabel(rice, items)).toBe('Actions for Rice');
		expect(actionLabel(milk, items)).toBe('Actions for Milk in fridge');
		expect(actionLabel(frozen, items)).toBe('Actions for milk in freezer');
	});
});
