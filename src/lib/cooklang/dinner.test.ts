import { describe, expect, it } from 'vitest';
import {
	applyDinnerServings,
	dinnerEntry,
	dinnerServings,
	isDinner,
	isServingsUnit,
	resolveDinner,
	servingsAmount,
	servingsCount,
	servingsLabel,
	withDinnerServings
} from './dinner';
import { parseMenu, serializeMenu, type MenuEntry } from './menu';

const isAnyPath = () => true;

describe('dinner servings', () => {
	it('reads whole numbers from 1 to 100', () => {
		expect(servingsCount(3)).toBe(3);
		expect(servingsCount('4')).toBe(4);
		expect(servingsCount(' 5 ')).toBe(5);
		expect(servingsCount(1)).toBe(1);
		expect(servingsCount(100)).toBe(100);
		expect(servingsCount(0)).toBeNull();
		expect(servingsCount(101)).toBeNull();
		expect(servingsCount(2.5)).toBeNull();
		expect(servingsCount('')).toBeNull();
		expect(servingsCount(true)).toBeNull();
		expect(servingsCount([3])).toBeNull();
		expect(servingsCount(' ')).toBeNull();
		expect(servingsCount('three')).toBeNull();
		expect(servingsCount(null)).toBeNull();
		expect(servingsCount(true)).toBeNull();
	});

	it('knows the servings unit in any case and spacing', () => {
		expect(isServingsUnit('servings')).toBe(true);
		expect(isServingsUnit(' Serving ')).toBe(true);
		expect(isServingsUnit('portions')).toBe(false);
		expect(isServingsUnit('')).toBe(false);
		expect(isServingsUnit(null)).toBe(false);
		expect(isServingsUnit(undefined)).toBe(false);
	});

	it('labels a number of servings', () => {
		expect(servingsLabel(1)).toBe('1 serving');
		expect(servingsLabel(4)).toBe('4 servings');
	});

	it('knows a dinner by its label', () => {
		expect(isDinner('Dinner')).toBe(true);
		expect(isDinner(' dinner ')).toBe(true);
		expect(isDinner('DINNER')).toBe(true);
		expect(isDinner('Lunch')).toBe(false);
		expect(isDinner('Dinner party')).toBe(false);
		expect(isDinner(null)).toBe(false);
	});

	it('reads the week default and the day overrides from the front matter', () => {
		expect(dinnerServings({})).toEqual({ week: null, days: {} });
		expect(
			dinnerServings({ 'dinner servings': 3, 'dinner servings by day': { '2026-12-11': 6, '2026-12-09': '2', friday: 4, '2026-12-10': 0 } })
		).toEqual({
			week: 3,
			days: { '2026-12-11': 6, '2026-12-09': 2 }
		});
		expect(dinnerServings({ 'dinner servings': 'lots', 'dinner servings by day': [6] })).toEqual({ week: null, days: {} });
		expect(dinnerServings({ 'dinner servings by day': null })).toEqual({ week: null, days: {} });
		expect(dinnerServings({ 'dinner servings by day': 'x' })).toEqual({ week: null, days: {} });
		const parsed = parseMenu('---\ndinner servings: 3\ndinner servings by day:\n  2026-12-11: 6\n---\n');
		expect(dinnerServings(parsed.meta)).toEqual({ week: 3, days: { '2026-12-11': 6 } });
	});

	it('resolves a day to its override, else the week default', () => {
		const settings = { week: 3, days: { '2026-12-11': 6 } };
		expect(resolveDinner(settings, '2026-12-11')).toBe(6);
		expect(resolveDinner(settings, '2026-12-10')).toBe(3);
		expect(resolveDinner({ week: null, days: {} }, '2026-12-10')).toBeNull();
	});

	it('writes the settings into the front matter in date order', () => {
		const meta = withDinnerServings({ title: 'Week 50, 2026' }, { week: 3, days: { '2026-12-11': 6, '2026-12-09': 2 } });
		expect(meta).toEqual({ title: 'Week 50, 2026', 'dinner servings': 3, 'dinner servings by day': { '2026-12-09': 2, '2026-12-11': 6 } });
		expect(Object.keys(meta['dinner servings by day'] as object)).toEqual(['2026-12-09', '2026-12-11']);
		const cleared = withDinnerServings(meta, { week: null, days: {} });
		expect(cleared['dinner servings']).toBeUndefined();
		expect(cleared['dinner servings by day']).toBeUndefined();
		expect(serializeMenu({ meta: cleared, days: [] })).toBe('---\ntitle: Week 50, 2026\n---\n\n');
		expect(serializeMenu({ meta, days: [] })).toBe(
			'---\ntitle: Week 50, 2026\ndinner servings: 3\ndinner servings by day:\n  2026-12-09: 2\n  2026-12-11: 6\n---\n\n'
		);
	});

	it('sets the servings of a dinner recipe', () => {
		const pasta: MenuEntry = { kind: 'recipe', path: 'Pasta', quantity: servingsAmount(2) };
		const twice: MenuEntry = {
			kind: 'recipe',
			path: 'Pasta',
			quantity: { value: { kind: 'number', value: 2 }, unit: null, scalable: true }
		};
		const bread: MenuEntry = { kind: 'ingredient', name: 'bread', quantity: null };
		expect(servingsAmount(6)).toEqual({ value: { kind: 'number', value: 6 }, unit: 'servings', scalable: true });
		expect(dinnerEntry(pasta, 6, isAnyPath)).toEqual({ kind: 'recipe', path: 'Pasta', quantity: servingsAmount(6) });
		expect(dinnerEntry(pasta, 6, () => false)).toBe(pasta);
		expect(dinnerEntry(bread, 6, isAnyPath)).toBe(bread);
		expect(dinnerEntry(pasta, null, isAnyPath)).toEqual({ kind: 'recipe', path: 'Pasta', quantity: null });
		expect(dinnerEntry({ ...pasta, quantity: { ...servingsAmount(1), unit: ' Serving ' } }, null, isAnyPath).quantity).toBeNull();
		expect(dinnerEntry(twice, null, isAnyPath)).toBe(twice);
		expect(dinnerEntry({ kind: 'recipe', path: 'Pasta', quantity: null }, null, isAnyPath)).toEqual({
			kind: 'recipe',
			path: 'Pasta',
			quantity: null
		});
		const checked: string[] = [];
		dinnerEntry(pasta, 6, (path) => {
			checked.push(path);
			return true;
		});
		expect(checked).toEqual(['Pasta']);
	});

	it('rewrites the dinners on the given dates', () => {
		const menu = parseMenu(
			'---\ndinner servings: 3\ndinner servings by day:\n  2026-12-11: 6\n---\n' +
				'== Wednesday (2026-12-09) ==\nDinner: @./Soup{}, @./Bread{1}, @salad{}\n\nLunch: @./Soup{}\n\n' +
				'== Friday (2026-12-11) ==\ndinner: @./Pasta{2%servings}\n\n' +
				'== Party ==\nDinner: @./Soup{}\n\n' +
				'== Monday (2026-12-14) ==\nDinner: @./Soup{}\n'
		);
		const updated = applyDinnerServings(menu, ['2026-12-09', '2026-12-11'], (path) => path !== 'Bread');
		expect(serializeMenu(updated)).toContain(
			'== Wednesday (2026-12-09) ==\n\nDinner: @./Soup{3%servings}, @./Bread{1}, @salad{}\n\nLunch: @./Soup{}\n\n' +
				'== Friday (2026-12-11) ==\n\ndinner: @./Pasta{6%servings}\n\n' +
				'== Party ==\n\nDinner: @./Soup{}\n\n' +
				'== Monday (2026-12-14) ==\n\nDinner: @./Soup{}\n'
		);
		const friday = applyDinnerServings(menu, ['2026-12-11'], isAnyPath);
		expect(serializeMenu(friday)).toContain('Dinner: @./Soup{}, @./Bread{1}, @salad{}');
		expect(serializeMenu(friday)).toContain('dinner: @./Pasta{6%servings}');
		const none = applyDinnerServings({ ...menu, meta: {} }, ['2026-12-11'], isAnyPath);
		expect(serializeMenu(none)).toContain('dinner: @./Pasta{}');
	});
});
