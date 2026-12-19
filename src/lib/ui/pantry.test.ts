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
	itemId,
	pantryBadges,
	pantryBody,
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

	it('filters by item name, ignoring case and spaces around the query', () => {
		expect(groupPantry(items, '  bUT ')).toEqual([{ name: 'fridge', items: [items[2]] }]);
	});

	it('keeps a whole section whose name matches', () => {
		expect(groupPantry(items, 'Fridge')).toEqual([{ name: 'fridge', items: [items[0], items[2]] }]);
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
	it('flags low stock and expiry, expiry first', () => {
		const fresh = item('Rice', 'cupboard', { quantity: q(2, 'kg'), low: q(500, 'g'), expire: '2027-01-01' });
		expect(pantryBadges(fresh, today)).toEqual([]);
		const atThreshold = item('Rice', 'cupboard', { quantity: q(500, 'g'), low: q(0.5, 'kg') });
		expect(pantryBadges(atThreshold, today)).toEqual([{ tone: 'warning', text: 'Running low' }]);
		expect(pantryBadges(item('Rice', 'cupboard', { expire: '2026-12-08' }), today)).toEqual([
			{ tone: 'warning', text: 'Expires in 3 days' }
		]);
		const milk = item('Milk', 'fridge', { quantity: q(0, 'l'), expire: '04.12.2026' });
		expect(pantryBadges(milk, today)).toEqual([
			{ tone: 'danger', text: 'Expired' },
			{ tone: 'warning', text: 'Running low' }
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
		expect(pantryForm(item('Salt', 'cupboard', { expire: 'soon' }))).toMatchObject({ expire: null, bought: null });
	});
});

function amount(text: string) {
	return pantryBody({ name: 'Rice', section: 'cupboard', quantity: text, low: '', expire: null, bought: null }).quantity;
}

describe('pantryBody', () => {
	it('turns typed amounts into Cooklang, keeps words, and turns dates into the CookCLI format', () => {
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
		expect(pantryBody({ name: 'Salt', section: 'spices', quantity: '  ', low: '', expire: null, bought: '2026-12-01' })).toMatchObject({
			quantity: null,
			low: null,
			expire: null,
			bought: '01.12.2026'
		});
		const typed: [string, string | null][] = [
			['', null],
			['2', '2'],
			[' 2   kg ', '2%kg'],
			['500g', '500%g'],
			['1 1/2 cups', '1.5%cups'],
			['1,5 l', '1.5%l'],
			['2-3 tins', '2-3%tins'],
			['2 % kg', '2%kg'],
			['a little', 'a little']
		];
		for (const [text, expected] of typed) expect(amount(text), text).toBe(expected);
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
