import { describe, expect, it } from 'vitest';
import {
	dinnerEntry,
	dinnerServings,
	isDinner,
	isServingsUnit,
	resolveDinner,
	servingsAmount,
	servingsCount,
	servingsLabel
} from './dinner';
import { parseMenu, type MenuEntry } from './menu';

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

	it('reads the week default and the day overrides from the front matter, and resolves a day to one of them', () => {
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
		const settings = { week: 3, days: { '2026-12-11': 6 } };
		expect(resolveDinner(settings, '2026-12-11')).toBe(6);
		expect(resolveDinner(settings, '2026-12-10')).toBe(3);
		expect(resolveDinner(settings, 'toString')).toBe(3);
		expect(resolveDinner({ week: null, days: {} }, '2026-12-10')).toBeNull();
	});

	it('sets the servings of a dinner recipe, and knows the servings unit in any case and spacing', () => {
		expect(isServingsUnit('servings')).toBe(true);
		expect(isServingsUnit(' Serving ')).toBe(true);
		expect(isServingsUnit('portions')).toBe(false);
		expect(isServingsUnit('')).toBe(false);
		expect(isServingsUnit(null)).toBe(false);
		expect(isServingsUnit(undefined)).toBe(false);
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
});
