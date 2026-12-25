import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AisleGroup, ShoppingUse } from '../cooklang/shopping-view';
import type { Quantity } from '../cooklang/types';
import {
	aisleOf,
	aisleOptions,
	arrangeGroups,
	countItems,
	isShownChecked,
	listServings,
	menuHint,
	menuWeek,
	quantitiesText,
	inBasketNotes,
	itemNotes,
	basketGroups,
	neededOn,
	otherDays,
	splitItems,
	startAutoRefresh,
	useNotes
} from './shopping';
import { shoppingItem, shoppingUse } from '../../test/fixtures/shopping-item';

const q = (value: number, unit: string | null = null): Quantity => ({ value: { kind: 'number', value }, unit, scalable: true });

describe('splitItems', () => {
	it('splits on new lines, semicolons and commas followed by a space', () => {
		expect(splitItems('2 kg potatoes, 1 l milk;eggs\nbread\r\nsalt')).toEqual(['2 kg potatoes', '1 l milk', 'eggs', 'bread', 'salt']);
	});

	it('keeps decimal commas and drops blank parts', () => {
		expect(splitItems('  1,5 kg flour ;; , \n  ')).toEqual(['1,5 kg flour']);
		expect(splitItems('')).toEqual([]);
	});
});

describe('neededOn and otherDays', () => {
	it('gives the last date on which the shopping item is needed, no date when that day is in the past, and the number of other days', () => {
		const cases: [(string | null)[], string | null, number][] = [
			[['2026-12-21', '2026-12-23', null], '2026-12-23', 1],
			[['2026-12-21', '2027-01-01'], '2027-01-01', 1],
			[['2026-12-22'], '2026-12-22', 0],
			[['2026-12-20', '2026-12-21', null], null, 1],
			[[null], null, 0]
		];
		for (const [dates, expected, others] of cases) {
			const item = shoppingItem('Cream', { uses: dates.map((date) => shoppingUse(date)) });
			expect(neededOn(item, '2026-12-22'), dates.join(',')).toBe(expected);
			expect(otherDays(item), dates.join(',')).toBe(others);
		}
	});
});

describe('arrangeGroups', () => {
	const groups: AisleGroup[] = [
		{ name: 'Produce', items: [shoppingItem('Apples', { checked: true }), shoppingItem('Basil'), shoppingItem('Carrots')] },
		{ name: 'Dairy', items: [shoppingItem('Milk', { checked: true })] }
	];

	it('sinks checked shopping items to the end of their group, keeping order', () => {
		const result = arrangeGroups(groups, new Map(), false);
		expect(result.map((g) => [g.name, g.items.map((r) => `${r.name}${r.checked ? '+' : ''}`)])).toEqual([
			['Produce', ['Basil', 'Carrots', 'Apples+']],
			['Dairy', ['Milk+']]
		]);
	});

	it('hides checked shopping items and groups left empty', () => {
		const result = arrangeGroups(groups, new Map(), true);
		expect(result).toEqual([{ name: 'Produce', items: [shoppingItem('Basil'), shoppingItem('Carrots')] }]);
	});
});

describe('countItems and isShownChecked', () => {
	it('counts every shopping item and the checked ones, with overrides', () => {
		const groups: AisleGroup[] = [
			{ name: 'A', items: [shoppingItem('One', { checked: true }), shoppingItem('Two')] },
			{ name: 'B', items: [shoppingItem('Three')] }
		];
		expect(countItems(groups, new Map())).toEqual({ total: 3, checked: 1 });
		expect(
			countItems(
				groups,
				new Map([
					['one', false],
					['three', true],
					['two', true]
				])
			)
		).toEqual({ total: 3, checked: 2 });
		expect(countItems([], new Map())).toEqual({ total: 0, checked: 0 });
		expect(isShownChecked(shoppingItem('One', { checked: true }), new Map())).toBe(true);
		expect(isShownChecked(shoppingItem('One', { checked: true }), new Map([['one', false]]))).toBe(false);
	});
});

describe('quantitiesText and itemNotes', () => {
	it('joins amounts with a plus', () => {
		expect(quantitiesText([q(2, 'kg'), q(3)])).toBe('2 kg + 3');
		expect(quantitiesText([])).toBe('');
		expect(quantitiesText([{ value: { kind: 'text', value: '' }, unit: null, scalable: false }, q(3)])).toBe('3');
	});

	it('lists amounts, optional amounts, recipes and pantry stock', () => {
		const flour = shoppingItem('Flour', {
			quantities: [q(500, 'g')],
			optionalQuantities: [q(1, 'tbsp')],
			sources: ['Bread', 'Pizza'],
			pantry: '1 kg'
		});
		expect(itemNotes(flour)).toEqual(['500 g', '1 tbsp optional', 'For Bread, Pizza', 'In pantry: 1 kg']);
	});

	it('says a loose item was added by hand, and lists a recipe titled "Added by hand" as a recipe', () => {
		expect(itemNotes(shoppingItem('Milk', { loose: true }))).toEqual(['Added by hand']);
		expect(itemNotes(shoppingItem('Carrots', { sources: ['Soup'], loose: true }))).toEqual(['For Soup', 'Added by hand']);
		expect(itemNotes(shoppingItem('Rice', { sources: ['Added by hand'] }))).toEqual(['For Added by hand']);
	});

	it('marks an item only some recipes may want as optional', () => {
		expect(itemNotes(shoppingItem('Chives', { optionalOnly: true }))).toEqual(['Optional']);
		expect(itemNotes(shoppingItem('Salt'))).toEqual([]);
	});
});

describe('basketGroups and inBasketNotes', () => {
	it('gives the items of each supermarket with the amounts in its basket, also an item with a missing amount', () => {
		const eggs = shoppingItem('Eggs', { sources: ['Cake'], inBasket: [{ supermarket: 'picnic', quantities: [q(6)] }] });
		const salt = shoppingItem('Salt', { inBasket: [{ supermarket: 'albert-heijn', quantities: [] }] });
		const onions = shoppingItem('Onions', {
			quantities: [q(2)],
			optionalQuantities: [q(1)],
			inBasket: [
				{ supermarket: 'albert-heijn', quantities: [q(3)] },
				{ supermarket: 'picnic', quantities: [q(1)] }
			]
		});
		const view = { inBasket: [eggs, salt], aisles: [{ name: 'Produce', items: [onions, shoppingItem('Milk')] }] };
		expect(basketGroups(view)).toEqual([
			{
				supermarket: 'albert-heijn',
				items: [
					{ item: salt, notes: [], hasMissing: false },
					{ item: onions, notes: ['3', 'The rest is left to buy'], hasMissing: true }
				]
			},
			{
				supermarket: 'picnic',
				items: [
					{ item: eggs, notes: ['6', 'For Cake'], hasMissing: false },
					{ item: onions, notes: ['1', 'The rest is left to buy'], hasMissing: true }
				]
			}
		]);
		expect([onions, salt, shoppingItem('Milk')].map((item) => inBasketNotes(item))).toEqual([['4 in basket'], ['Partly in basket'], []]);
	});
});

describe('useNotes', () => {
	it('gives the amounts to buy, the amounts at home, and which amounts are optional', () => {
		const cases: [Partial<ShoppingUse>, string[]][] = [
			[{ quantities: [q(200, 'ml'), q(1)] }, ['200 ml + 1']],
			[{ quantities: [q(200, 'ml')], atHome: [q(100, 'ml')] }, ['200 ml to buy', '100 ml at home']],
			[{ atHome: [q(100, 'ml')], covered: true }, ['100 ml at home']],
			[{ optionalQuantities: [q(20, 'g')], optionalAtHome: [q(30, 'g')], optionalOnly: true }, ['20 g optional', '30 g optional, at home']],
			[{ optionalQuantities: [q(20, 'g')], optionalOnly: true }, ['20 g optional']],
			[{ optionalAtHome: [q(30, 'g')], optionalOnly: true, covered: true }, ['30 g optional, at home']],
			[{ atHome: [q(100, 'ml')], optionalAtHome: [q(30, 'g')], covered: true }, ['100 ml at home', '30 g optional, at home']],
			[{ optionalOnly: true, covered: true }, ['Optional', 'At home']],
			[{ covered: true }, ['At home']],
			[{}, []]
		];
		for (const [extra, expected] of cases) expect(useNotes(shoppingUse(null, extra))).toEqual(expected);
	});
});

describe('menuHint', () => {
	it('names a week menu and how it is scaled', () => {
		expect(menuHint(null)).toBe('Week menu');
		expect(menuHint(q(2))).toBe('Week menu × 2');
		expect(menuHint(q(6, 'servings'))).toBe('Week menu · 6 servings');
		expect(menuHint(q(2, ' '))).toMatch(/^Week menu × 2/v);
		expect(menuHint({ value: { kind: 'text', value: 'lots' }, unit: null, scalable: false })).toBe('Week menu × lots');
	});
});

describe('menuWeek', () => {
	it('finds the planner week of a week menu', () => {
		expect(menuWeek('Plans/2026-W49.menu')).toBe('2026-W49');
		expect(menuWeek('2026-W49.menu')).toBe('2026-W49');
		expect(menuWeek('Plans/2026-W54.menu')).toBeNull();
		expect(menuWeek('Plans/x2026-W49.menu')).toBeNull();
		expect(menuWeek('Plans/2026-W49.menu.bak')).toBeNull();
		expect(menuWeek('Plans/Party.menu')).toBeNull();
	});
});

describe('listServings', () => {
	it('uses the recipe servings when the list gives no amount', () => {
		expect(listServings(null, 4)).toBe(4);
		expect(listServings(null, null)).toBe(1);
	});

	it('reads servings, and multiplies a plain number by the recipe servings', () => {
		expect(listServings(q(6, 'servings'), 4)).toBe(6);
		expect(listServings(q(1, ' Serving '), 4)).toBe(1);
		expect(listServings(q(2), 4)).toBe(8);
		expect(listServings(q(2, ''), null)).toBe(2);
		expect(listServings(q(2, ' '), 4)).toBe(8);
	});

	it('gives null for other units and text amounts', () => {
		expect(listServings(q(1, 'loaf'), 4)).toBeNull();
		expect(listServings({ value: { kind: 'text', value: 'some' }, unit: null, scalable: false }, 4)).toBeNull();
	});
});

describe('aisleOptions and aisleOf', () => {
	const groups: AisleGroup[] = [
		{ name: 'Produce', items: [shoppingItem('Apples')] },
		{ name: 'Bakery', items: [shoppingItem('Bread')] },
		{ name: 'Other', items: [shoppingItem('Glue')] }
	];

	it('offers configured aisles, then other groups, without duplicates or Other', () => {
		expect(aisleOptions(['produce', ' Dairy ', '', 'Dairy'], groups)).toEqual(['produce', 'Dairy', 'Bakery']);
	});

	it("finds an item's aisle, or null in Other or when missing", () => {
		expect(aisleOf(groups, 'bread')).toBe('Bakery');
		expect(aisleOf(groups, 'glue')).toBeNull();
		expect(aisleOf([{ name: 'Produce', items: [shoppingItem('Apples'), shoppingItem('Pears')] }], 'pears')).toBe('Produce');
		expect(aisleOf(groups, 'nothing')).toBeNull();
	});
});

function visibleDocument(): EventTarget & { visibilityState: DocumentVisibilityState } {
	return Object.assign(new EventTarget(), { visibilityState: 'visible' as const });
}

function setup(isBusy = false) {
	vi.useFakeTimers();
	const target = new EventTarget();
	const document_ = visibleDocument();
	const pending: (() => void)[] = [];
	const refresh = vi.fn(async () => {
		await new Promise<void>((resolve) => {
			pending.push(resolve);
		});
	});
	const onError = vi.fn();
	const state = { busy: isBusy };
	const stop = startAutoRefresh({ refresh, busy: () => state.busy, onError, interval: 1000, target, document: document_ });
	return {
		target,
		doc: document_,
		refresh,
		onError,
		stop,
		state,
		finish: () => {
			pending.at(-1)?.();
		}
	};
}

describe('startAutoRefresh', () => {
	afterEach(() => vi.useRealTimers());

	it('refreshes on an interval, on focus and when the page becomes visible', async () => {
		const { target, doc, refresh, finish, stop } = setup();
		vi.advanceTimersByTime(999);
		expect(refresh).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(refresh).toHaveBeenCalledTimes(1);
		target.dispatchEvent(new Event('focus'));
		expect(refresh).toHaveBeenCalledTimes(1);
		finish();
		await vi.advanceTimersByTimeAsync(0);
		target.dispatchEvent(new Event('focus'));
		expect(refresh).toHaveBeenCalledTimes(2);
		finish();
		await vi.advanceTimersByTimeAsync(0);
		doc.dispatchEvent(new Event('visibilitychange'));
		expect(refresh).toHaveBeenCalledTimes(3);
		finish();
		await vi.advanceTimersByTimeAsync(0);
		stop();
		vi.advanceTimersByTime(5000);
		target.dispatchEvent(new Event('focus'));
		doc.dispatchEvent(new Event('visibilitychange'));
		expect(refresh).toHaveBeenCalledTimes(3);
	});

	it('waits while hidden or while a change is being saved', () => {
		const { doc, refresh, state, stop } = setup(true);
		vi.advanceTimersByTime(1000);
		expect(refresh).not.toHaveBeenCalled();
		state.busy = false;
		doc.visibilityState = 'hidden';
		vi.advanceTimersByTime(1000);
		expect(refresh).not.toHaveBeenCalled();
		doc.visibilityState = 'visible';
		vi.advanceTimersByTime(1000);
		expect(refresh).toHaveBeenCalledTimes(1);
		stop();
	});

	it('reports a failed refresh and tries again later', async () => {
		vi.useFakeTimers();
		const target = new EventTarget();
		const document_ = visibleDocument();
		const error = new Error('offline');
		const refresh = vi.fn(async () => {
			throw error;
		});
		const onError = vi.fn();
		const stop = startAutoRefresh({ refresh, busy: () => false, onError, target, document: document_ });
		await vi.advanceTimersByTimeAsync(29_999);
		expect(refresh).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(onError).toHaveBeenCalledWith(error);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(refresh).toHaveBeenCalledTimes(2);
		stop();
	});
});
