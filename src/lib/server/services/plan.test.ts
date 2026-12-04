import { afterEach, describe, expect, it } from 'vitest';
import type { RecipeStore } from '../store';
import { alice, git } from '../test-helpers';
import { addToPlan, checkDate, checkWeek, dateDays, moveInPlan, readWeek, removeFromPlan, weekFile } from './plan';
import { seededStore } from './test-store';

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
	await cleanup?.();
	cleanup = null;
});

async function setup(files: Record<string, string> = {}): Promise<RecipeStore> {
	const seeded = await seededStore({
		'Mains/Pasta.cook': '---\ntitle: Pasta Carbonara\n---\nCook @spaghetti{200%g}.\n',
		'Soup.cook': 'Boil @water.\n',
		...files
	});
	cleanup = seeded.cleanup;
	return seeded.store;
}

describe('plan helpers', () => {
	it('validates weeks and dates', () => {
		expect(checkWeek('2026-W49')).toBe('2026-W49');
		expect(() => checkWeek('2026-49')).toThrow('is not a week');
		expect(checkDate('2026-12-04')).toBe('2026-12-04');
		expect(() => checkDate('2026-13-45')).toThrow('is not a date');
		expect(() => checkDate('04-12-2026')).toThrow('is not a date');
		expect(weekFile('Plans', '2026-W49')).toBe('Plans/2026-W49.menu');
		expect(() => weekFile('../Plans', '2026-W49')).toThrow();
	});

	it('dates days written by weekday only', () => {
		const menu = dateDays(
			{
				meta: {},
				days: [
					{ name: 'monday', date: null, meals: [] },
					{ name: 'Feast day', date: null, meals: [] },
					{ name: null, date: null, meals: [] },
					{ name: 'Sunday', date: '2026-01-01', meals: [] }
				]
			},
			'2026-W49'
		);
		expect(menu.days.map((d) => [d.name, d.date])).toEqual([
			['Monday', '2026-11-30'],
			['Feast day', null],
			[null, null],
			['Sunday', '2026-01-01']
		]);
	});
});

describe('plan service', () => {
	it('shows an empty week', async () => {
		const store = await setup();
		const week = await readWeek(store, 'Plans', '2026-W49');
		expect(week).toMatchObject({ week: '2026-W49', file: 'Plans/2026-W49.menu', exists: false, previous: '2026-W48', next: '2026-W50', other: [] });
		expect(week.days.map((d) => [d.date, d.name, d.meals.length])).toEqual([
			['2026-11-30', 'Monday', 0],
			['2026-12-01', 'Tuesday', 0],
			['2026-12-02', 'Wednesday', 0],
			['2026-12-03', 'Thursday', 0],
			['2026-12-04', 'Friday', 0],
			['2026-12-05', 'Saturday', 0],
			['2026-12-06', 'Sunday', 0]
		]);
		expect((await readWeek(store, 'Plans', '2027-W01')).previous).toBe('2026-W53');
	});

	it('plans, moves and removes meals', async () => {
		const store = await setup();
		await addToPlan(store, alice, 'Plans', '2026-12-04', 'Dinner', { kind: 'recipe', path: 'Mains/Pasta', quantity: { value: { kind: 'number', value: 4 }, unit: 'servings', scalable: true } });
		await addToPlan(store, alice, 'Plans', '2026-12-04', ' dinner ', { kind: 'ingredient', name: 'baguette', quantity: null });
		await addToPlan(store, alice, 'Plans', '2026-11-30', null, { kind: 'recipe', path: 'Soup', quantity: null });
		expect(await store.readData('Plans/2026-W49.menu')).toBe(
			'---\ntitle: Week 49, 2026\n---\n\n== Monday (2026-11-30) ==\n\n@./Soup{}\n\n== Friday (2026-12-04) ==\n\nDinner: @./Mains/Pasta{4%servings}, @baguette{}\n'
		);
		let week = await readWeek(store, 'Plans', '2026-W49');
		expect(week.exists).toBe(true);
		expect(week.days[4].meals).toEqual([
			{
				label: 'Dinner',
				entries: [
					{ kind: 'recipe', path: 'Mains/Pasta', name: 'Pasta', title: 'Pasta Carbonara', image: null, quantity: { value: { kind: 'number', value: 4 }, unit: 'servings', scalable: true }, found: true },
					{ kind: 'ingredient', path: null, name: 'baguette', title: 'baguette', image: null, quantity: null, found: true }
				]
			}
		]);

		await moveInPlan(store, alice, 'Plans', { date: '2026-12-04', meal: 0, entry: 0 }, { date: '2026-12-07', label: 'Lunch' });
		week = await readWeek(store, 'Plans', '2026-W49');
		expect(week.days[4].meals[0].entries.map((e) => e.name)).toEqual(['baguette']);
		expect((await readWeek(store, 'Plans', '2026-W50')).days[0].meals).toMatchObject([{ label: 'Lunch', entries: [{ path: 'Mains/Pasta' }] }]);

		const removed = await removeFromPlan(store, alice, 'Plans', '2026-12-04', 0, 0);
		expect(removed).toEqual({ kind: 'ingredient', name: 'baguette', quantity: null });
		await expect(removeFromPlan(store, alice, 'Plans', '2026-12-04', 0, 0)).rejects.toMatchObject({ status: 404 });
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe(
			'Plan Pasta on Friday 2026-12-04; Plan baguette on Friday 2026-12-04; Plan Soup on Monday 2026-11-30; Unplan Pasta on Friday 2026-12-04; Plan Pasta on Monday 2026-12-07; Unplan baguette on Friday 2026-12-04'
		);
	});

	it('refuses unknown recipes and empty names', async () => {
		const store = await setup();
		await expect(addToPlan(store, alice, 'Plans', '2026-12-04', null, { kind: 'recipe', path: 'Nope', quantity: null })).rejects.toMatchObject({ status: 404 });
		await expect(addToPlan(store, alice, 'Plans', '2026-12-04', null, { kind: 'ingredient', name: ' ', quantity: null })).rejects.toMatchObject({ status: 400 });
		await expect(addToPlan(store, alice, 'Plans', 'friday', null, { kind: 'ingredient', name: 'x', quantity: null })).rejects.toMatchObject({ status: 400 });
	});

	it('works with menus written by hand', async () => {
		const store = await setup({
			'Plans/2026-W49.menu': '---\nservings: 2\n---\n== Monday ==\nDinner: @./Soup\n\n== Friday (2026-12-04) ==\n@./Gone{}\n\n== Friday (2026-12-04) ==\nLunch: @./Mains/Pasta{}\n\n== Party ==\n@cake{1}\n'
		});
		const week = await readWeek(store, 'Plans', '2026-W49');
		expect(week.days[0].meals[0].entries[0]).toMatchObject({ title: 'Soup', found: true });
		expect(week.days[4].meals.map((m) => [m.label, m.entries[0].title, m.entries[0].found])).toEqual([
			[null, 'Gone', false],
			['Lunch', 'Pasta Carbonara', true]
		]);
		expect(week.other).toEqual([{ name: 'Party', date: null, meals: [{ label: null, entries: [expect.objectContaining({ name: 'cake' })] }] }]);

		await removeFromPlan(store, alice, 'Plans', '2026-12-04', 1, 0);
		await addToPlan(store, alice, 'Plans', '2026-12-01', 'Dinner', { kind: 'recipe', path: 'Soup', quantity: null });
		expect(await store.readData('Plans/2026-W49.menu')).toBe(
			'---\nservings: 2\n---\n\n== Monday (2026-11-30) ==\n\nDinner: @./Soup{}\n\n== Tuesday (2026-12-01) ==\n\nDinner: @./Soup{}\n\n== Friday (2026-12-04) ==\n\n@./Gone{}\n\n== Party ==\n\n@cake{1}\n'
		);
	});
});
