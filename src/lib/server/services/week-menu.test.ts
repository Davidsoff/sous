import { mkdirSync, rmSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RecipeStore } from '../store';
import { isoWeek } from '../../cooklang/calendar';
import { dinnerServings } from '../../cooklang/dinner';
import { parseQuantity } from '../../cooklang/quantity';
import { alice, directoryOf, git } from '../test-helpers';
import { readWeek } from './plan';
import { addToPlan, checkDate, checkWeek, moveInPlan, readWeekMenu, removeFromPlan, setDinnerServings } from './week-menu';
import { addRecipes } from '../shopping';
import { holdRead, seededStore } from './test-store';

// The folder order of readdir() depends on the file system; one test fixes it.
vi.mock('node:fs/promises', async (original) => {
	const fs = await original<typeof import('node:fs/promises')>();
	return { ...fs, readdir: vi.fn(fs.readdir) };
});

const bob = { name: 'Bob', email: 'bob@test' };

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function setup(files: Record<string, string> = {}): Promise<RecipeStore> {
	const seeded = await seededStore({
		'Mains/Pasta.cook': '---\ntitle: Pasta Carbonara\n---\nCook @spaghetti{200%g}.\n',
		'Soup.cook': 'Boil @water.\n',
		...files
	});
	cleanups.push(seeded.cleanup);
	return seeded.store;
}

async function servingsOf(store: RecipeStore, week: string): Promise<number | null> {
	const { menu } = await readWeekMenu(store, week);
	return dinnerServings(menu.meta).week;
}

async function referenceAt(store: RecipeStore, date: string, meal: number, entry: number): Promise<string> {
	const { days } = await readWeek(store, isoWeek(date));
	return days.find((day) => day.date === date)!.meals[meal]!.entries[entry]!.ref;
}

describe('weeks and dates', () => {
	it('validates weeks and dates', () => {
		expect(checkWeek('2026-W49')).toBe('2026-W49');
		expect(checkWeek('2026-W53')).toBe('2026-W53');
		for (const week of ['2026-49', '2025-W53', '2026-W00', '2026-W49x']) {
			expect(() => checkWeek(week)).toThrow(
				expect.objectContaining({ name: 'InputError', status: 400, message: '"week" must be a week that exists, like 2026-W49' })
			);
		}
		expect(checkDate('2026-12-04')).toBe('2026-12-04');
		expect(checkDate('2028-02-29')).toBe('2028-02-29');
		for (const date of ['2026-13-45', '2026-02-31', '2026-02-29', '2026-99-99', '04-12-2026', '2026-12-04x']) {
			expect(() => checkDate(date)).toThrow(
				expect.objectContaining({ name: 'InputError', status: 400, message: '"date" must be a real date like 2026-12-04' })
			);
		}
		expect(() => checkDate('2026-12-4', 'toDate')).toThrow('"toDate" must be a real date like 2026-12-04');
	});
});

describe('planning dishes', () => {
	it('plans, moves and removes meals', async () => {
		const store = await setup();
		await addToPlan(
			store,
			alice,
			{ date: '2026-12-04', label: 'Dinner' },
			{
				kind: 'recipe',
				path: 'Mains/Pasta',
				quantity: { value: { kind: 'number', value: 4 }, unit: 'servings', scalable: true }
			}
		);
		await addToPlan(store, alice, { date: '2026-12-04', label: ' dinner ' }, { kind: 'ingredient', name: 'baguette', quantity: null });
		await addToPlan(store, alice, { date: '2026-11-30', label: null }, { kind: 'recipe', path: 'Soup', quantity: null });
		expect(await store.readData('Plans/2026-W49.menu')).toBe(
			'---\ntitle: Week 49, 2026\n---\n\n== Monday (2026-11-30) ==\n\n@./Soup{}\n\n== Friday (2026-12-04) ==\n\nDinner: @./Mains/Pasta{4%servings}, @baguette{}\n'
		);
		let week = await readWeek(store, '2026-W49');
		expect(week.exists).toBe(true);
		expect(week.days.at(4)?.meals).toEqual([
			{
				label: 'Dinner',
				entries: [
					{
						kind: 'recipe',
						path: 'Mains/Pasta',
						name: 'Pasta',
						title: 'Pasta Carbonara',
						image: null,
						quantity: { value: { kind: 'number', value: 4 }, unit: 'servings', scalable: true },
						amountText: '4 servings',
						cookServings: null,
						found: true,
						ref: expect.stringMatching(/^2026-12-04\./v) as string
					},
					{
						kind: 'ingredient',
						path: null,
						name: 'baguette',
						title: 'baguette',
						image: null,
						quantity: null,
						amountText: '',
						cookServings: null,
						found: true,
						ref: expect.stringMatching(/^2026-12-04\./v) as string
					}
				]
			}
		]);

		await moveInPlan(store, alice, await referenceAt(store, '2026-12-04', 0, 0), { date: '2026-12-07', label: 'Lunch' });
		week = await readWeek(store, '2026-W49');
		expect(
			week.days
				.at(4)
				?.meals.at(0)
				?.entries.map((e) => e.name)
		).toEqual(['baguette']);
		const week2 = await readWeek(store, '2026-W50');
		expect(week2.days.at(0)?.meals).toMatchObject([{ label: 'Lunch', entries: [{ path: 'Mains/Pasta' }] }]);

		const baguette = await referenceAt(store, '2026-12-04', 0, 0);
		await removeFromPlan(store, alice, baguette);
		await expect(removeFromPlan(store, alice, baguette)).rejects.toMatchObject({ status: 404 });
		await store.flush();
		expect(git(directoryOf(store), 'log', '-1', '--format=%s').trim()).toBe(
			'Plan Pasta on Friday 2026-12-04; Plan baguette on Friday 2026-12-04; Plan Soup on Monday 2026-11-30; Move Pasta to Monday 2026-12-07; Unplan baguette on Friday 2026-12-04'
		);
	});

	it('shows recipe photos, days of other weeks and trimmed meal names', async () => {
		const store = await setup({
			'Soup.jpg': 'jpeg',
			'Plans/2026-W49.menu': '== Monday (2026-11-30) ==\n@./Soup{}\n\n== Monday (2026-12-07) ==\n@cake{1}\n'
		});
		await addToPlan(store, alice, { date: '2026-12-01', label: ' Lunch ' }, { kind: 'ingredient', name: 'rice', quantity: null });
		await addToPlan(store, alice, { date: '2026-12-02', label: ' ' }, { kind: 'ingredient', name: 'beans', quantity: null });
		const week = await readWeek(store, '2026-W49');
		expect(week.days.at(0)?.meals.at(0)?.entries.at(0)?.image).toMatch(/^\/images\/Soup\.jpg\?v=\d+$/v);
		expect(week.other).toEqual([
			{ name: 'Monday', date: '2026-12-07', meals: [{ label: null, entries: [expect.objectContaining({ name: 'cake' })] }] }
		]);
		const text = await store.readData('Plans/2026-W49.menu');
		expect(text).toContain('== Tuesday (2026-12-01) ==\n\nLunch: @rice{}\n');
		expect(text).toContain('== Wednesday (2026-12-02) ==\n\n@beans{}\n');
	});

	it('says what is missing in plain words', async () => {
		const store = await setup();
		await expect(
			addToPlan(store, alice, { date: '2026-12-04', label: null }, { kind: 'ingredient', name: ' ', quantity: null })
		).rejects.toThrow('Name what to add');
		for (const ref of ['2026-12-04.gone', 'gone']) {
			await expect(removeFromPlan(store, alice, ref)).rejects.toMatchObject({
				status: 404,
				message: 'That dish is no longer planned'
			});
		}
	});

	it('refuses unknown recipes and empty names', async () => {
		const store = await setup();
		await expect(
			addToPlan(store, alice, { date: '2026-12-04', label: null }, { kind: 'recipe', path: 'Nope', quantity: null })
		).rejects.toMatchObject({ status: 404 });
		await expect(
			addToPlan(store, alice, { date: '2026-12-04', label: null }, { kind: 'ingredient', name: ' ', quantity: null })
		).rejects.toMatchObject({ name: 'InputError', status: 400 });
		await expect(
			addToPlan(store, alice, { date: 'friday', label: null }, { kind: 'ingredient', name: 'x', quantity: null })
		).rejects.toMatchObject({ status: 400 });
		await expect(
			addToPlan(store, alice, { date: '2026-02-31', label: null }, { kind: 'ingredient', name: 'x', quantity: null })
		).rejects.toThrow('"date" must be a real date like 2026-12-04');
		await expect(readWeek(store, '2025-W53')).rejects.toThrow('"week" must be a week that exists, like 2026-W49');
		expect(store.dataExists('Plans')).toBe(false);
	});

	it('works with menus written by hand', async () => {
		const store = await setup({
			'Plans/2026-W49.menu':
				'---\nservings: 2\n---\n== Monday ==\nDinner: @./Soup\n\n== Friday (2026-12-04) ==\n@./Gone{}\n\n== Friday (2026-12-04) ==\nLunch: @./Mains/Pasta{}\n\n== Party ==\n@cake{1}\n'
		});
		const week = await readWeek(store, '2026-W49');
		expect(week.days.at(0)?.meals.at(0)?.entries.at(0)).toMatchObject({ title: 'Soup', found: true });
		expect(week.days.at(4)?.meals.map((m) => [m.label, m.entries.at(0)?.title, m.entries.at(0)?.found])).toEqual([
			[null, 'Gone', false],
			['Lunch', 'Pasta Carbonara', true]
		]);
		expect(week.other).toEqual([
			{ name: 'Party', date: null, meals: [{ label: null, entries: [expect.objectContaining({ name: 'cake' })] }] }
		]);

		await removeFromPlan(store, alice, await referenceAt(store, '2026-12-04', 1, 0));
		await addToPlan(store, alice, { date: '2026-12-01', label: 'Dinner' }, { kind: 'recipe', path: 'Soup', quantity: null });
		expect(await store.readData('Plans/2026-W49.menu')).toBe(
			'---\nservings: 2\n---\n== Monday ==\nDinner: @./Soup\n\n== Tuesday (2026-12-01) ==\n\nDinner: @./Soup{}\n\n== Friday (2026-12-04) ==\n@./Gone{}\n\n== Party ==\n@cake{1}\n'
		);
	});
});

const twoServings = { value: { kind: 'number' as const, value: 2 }, unit: 'servings', scalable: true };

const fridayMenu = (friday: string, override: string, extra = '') =>
	`---\ntitle: Week 50\n${override}---\n\n${extra}== Friday (2026-12-11) ==\n\nDinner: ${friday}\n`;
const overrideOf = (servings: number) => `dinner servings by day:\n  2026-12-11: ${String(servings)}\n`;

describe('dinner servings', () => {
	const recipes = {
		'Stew.cook': '---\nservings: 4\n---\nCook @beef{500%g}.\n',
		'Curry.cook': '---\nservings: 2\n---\nCook @rice{200%g}.\n'
	};

	it('sets the week default, rewrites every dinner of the week and lets the shopping list follow', async () => {
		const store = await setup({
			...recipes,
			'Plans/2026-W50.menu':
				'---\ntitle: Week 50\n---\n== Monday (2026-12-07) ==\nDinner: @./Stew{}, @./Soup{2}, @bread{}\n\nLunch: @./Curry{}\n\n== Friday (2026-12-11) ==\ndinner: @./Curry{1%servings}\n\n== Monday (2026-12-14) ==\nDinner: @./Stew{}\n'
		});
		await setDinnerServings(store, alice, '2026-W50', null, 3);
		expect(await store.readData('Plans/2026-W50.menu')).toBe(
			'---\ntitle: Week 50\ndinner servings: 3\n---\n== Monday (2026-12-07) ==\nDinner: @./Stew{3%servings}, @./Soup{2}, @bread{}\n\nLunch: @./Curry{}\n\n== Friday (2026-12-11) ==\ndinner: @./Curry{3%servings}\n\n== Monday (2026-12-14) ==\nDinner: @./Stew{}\n'
		);
		let week = await readWeek(store, '2026-W50');
		expect(week.dinnerServings).toBe(3);
		expect(week.days.map((d) => d.dinner)).toEqual(Array.from({ length: 7 }, () => ({ servings: 3, changed: false })));

		await setDinnerServings(store, alice, '2026-W50', '2026-12-11', 6);
		await setDinnerServings(store, alice, '2026-W50', '2026-12-09', 1);
		expect(await store.readData('Plans/2026-W50.menu')).toContain(
			'dinner servings: 3\ndinner servings by day:\n  2026-12-09: 1\n  2026-12-11: 6\n---\n== Monday (2026-12-07) ==\nDinner: @./Stew{3%servings}'
		);
		expect(await store.readData('Plans/2026-W50.menu')).toContain('dinner: @./Curry{6%servings}');
		week = await readWeek(store, '2026-W50');
		expect(week.days.at(2)?.dinner).toEqual({ servings: 1, changed: true });
		expect(week.days.at(4)?.dinner).toEqual({ servings: 6, changed: true });
		expect(week.days.at(0)?.dinner).toEqual({ servings: 3, changed: false });

		await addToPlan(store, alice, { date: '2026-12-11', label: 'Dinner' }, { kind: 'recipe', path: 'Stew', quantity: twoServings });
		await addToPlan(store, alice, { date: '2026-12-11', label: 'Lunch' }, { kind: 'recipe', path: 'Stew', quantity: twoServings });
		await addToPlan(store, alice, { date: '2026-12-10', label: ' dinner ' }, { kind: 'recipe', path: 'Soup', quantity: null });
		await addToPlan(store, alice, { date: '2026-12-10', label: 'Dinner' }, { kind: 'recipe', path: 'Curry', quantity: null });
		let text = await store.readData('Plans/2026-W50.menu');
		expect(text).toContain('== Thursday (2026-12-10) ==\n\ndinner: @./Soup{}, @./Curry{3%servings}');
		expect(text).toContain('dinner: @./Curry{6%servings}, @./Stew{6%servings}\n\nLunch: @./Stew{2%servings}');

		await setDinnerServings(store, alice, '2026-W50', '2026-12-11', null);
		text = await store.readData('Plans/2026-W50.menu');
		expect(text).toContain('dinner servings by day:\n  2026-12-09: 1\n---');
		expect(text).toContain('dinner: @./Curry{3%servings}, @./Stew{3%servings}');

		await setDinnerServings(store, alice, '2026-W50', '2026-12-09', null);
		await setDinnerServings(store, alice, '2026-W50', null, null);
		text = await store.readData('Plans/2026-W50.menu');
		expect(text.startsWith('---\ntitle: Week 50\n---\n')).toBe(true);
		expect(text).toContain('Dinner: @./Stew{}, @./Soup{2}, @bread{}');
		expect(text).toContain('dinner: @./Curry{}, @./Stew{}');
		const week2 = await readWeek(store, '2026-W50');
		expect(week2.days.at(4)?.dinner).toEqual({ servings: null, changed: false });

		await store.flush();
		expect(git(directoryOf(store), 'log', '-1', '--format=%s').trim()).toBe(
			[
				'Set dinner to 3 servings for Week 50, 2026',
				'Set dinner to 6 servings on Friday 2026-12-11',
				'Set dinner to 1 serving on Wednesday 2026-12-09',
				'Plan Stew on Friday 2026-12-11',
				'Plan Stew on Friday 2026-12-11',
				'Plan Soup on Thursday 2026-12-10',
				'Plan Curry on Thursday 2026-12-10',
				"Use the week's dinner servings on Friday 2026-12-11",
				"Use the week's dinner servings on Wednesday 2026-12-09",
				'Remove the dinner servings for Week 50, 2026'
			]
				.filter((m, index, all) => all.indexOf(m) === index)
				.join('; ')
		);
		{
			const store = await setup(recipes);
			await addToPlan(store, alice, { date: '2026-12-07', label: 'Dinner' }, { kind: 'recipe', path: 'Stew', quantity: null });
			await addToPlan(store, alice, { date: '2026-12-11', label: 'Dinner' }, { kind: 'recipe', path: 'Stew', quantity: null });
			await setDinnerServings(store, alice, '2026-W50', null, 2);
			await setDinnerServings(store, alice, '2026-W50', '2026-12-11', 6);
			const view = await addRecipes(store, alice, [{ path: 'Plans/2026-W50.menu', quantity: null }]);
			// 500 g serves 4: Monday cooks 2 (250 g), Friday cooks 6 (750 g).
			const beef = view.aisles.flatMap((aisle) => aisle.items).find((item) => item.name === 'beef');
			expect(beef?.quantities).toEqual([{ value: { kind: 'number', value: 1 }, unit: 'kg', scalable: true }]);
		}
		{
			const store = await setup(recipes);
			await setDinnerServings(store, alice, '2026-W05', null, 3);
			expect(await store.readData('Plans/2026-W05.menu')).toBe('---\ntitle: Week 5, 2026\ndinner servings: 3\n---\n\n');
			await store.flush();
			expect(git(directoryOf(store), 'log', '-1', '--format=%s').trim()).toBe('Set dinner to 3 servings for Week 5, 2026');
		}
	});

	it('adds only the dinner servings to a menu without front matter', async () => {
		const store = await setup({ ...recipes, 'Plans/2026-W50.menu': '== Monday ==\nDinner: @./Stew\n' });
		await addToPlan(store, alice, { date: '2026-12-07', label: 'Lunch' }, { kind: 'recipe', path: 'Curry', quantity: null });
		expect(await store.readData('Plans/2026-W50.menu')).toBe('== Monday ==\nDinner: @./Stew\n\nLunch: @./Curry{}\n');
		await setDinnerServings(store, alice, '2026-W50', null, 2);
		expect(await store.readData('Plans/2026-W50.menu')).toBe(
			'---\ndinner servings: 2\n---\n\n== Monday ==\nDinner: @./Stew{2%servings}\n\nLunch: @./Curry{}\n'
		);
	});

	it.each([
		['YAML that is not correct', 'title: My week\nnotes: "keep: me', /at line 3/v],
		['a list', '- keep me', /it must have keys with values/v],
		['only text', 'keep me', /it must have keys with values/v]
	])('says that the front matter is %s, and does not write over it', async (_case, frontMatter, reason) => {
		const text = `---\n${frontMatter}\n---\n== Friday (2026-12-11) ==\nDinner: @./Stew{}\n`;
		const store = await setup({ ...recipes, 'Plans/2026-W50.menu': text });
		const { problem } = await readWeek(store, '2026-W50');
		expect(problem).toMatch(/^The front matter of Plans\/2026-W50\.menu cannot be read: .*[^.:]\. Fix the file in git first\.$/v);
		expect(problem).toMatch(reason);
		const refused = { status: 409, message: problem };
		const stew = { kind: 'recipe' as const, path: 'Stew', quantity: null };
		await expect(addToPlan(store, alice, { date: '2026-12-08', label: 'Dinner' }, stew)).rejects.toMatchObject(refused);
		await expect(setDinnerServings(store, alice, '2026-W50', null, 2)).rejects.toMatchObject(refused);
		expect(await store.readData('Plans/2026-W50.menu')).toBe(text);

		const list = await addRecipes(store, alice, [{ path: 'Plans/2026-W50.menu', quantity: null }]);
		expect(list.aisles.flatMap((aisle) => aisle.items.map((item) => item.name))).toContain('beef');
		await addToPlan(store, alice, { date: '2026-12-15', label: 'Lunch' }, stew);
		expect(await readWeek(store, '2026-W51')).toMatchObject({ exists: true, problem: null });
	});

	it('rewrites only the day that gets an override', async () => {
		const store = await setup({
			...recipes,
			'Plans/2026-W50.menu':
				'---\ndinner servings: 3\n---\n== Monday (2026-12-07) ==\nDinner: @./Stew{5%servings}\n\n== Friday (2026-12-11) ==\nDinner: @./Stew{}\n'
		});
		await setDinnerServings(store, alice, '2026-W50', '2026-12-11', 6);
		const text = await store.readData('Plans/2026-W50.menu');
		expect(text).toContain('Dinner: @./Stew{5%servings}');
		expect(text).toContain('== Friday (2026-12-11) ==\nDinner: @./Stew{6%servings}');
	});

	it.each([
		['6%servings', overrideOf(6), '@./Curry{6%servings}, @bread{}, @./Stew{6%servings}'],
		['2', overrideOf(8), '@./Curry{8%servings}, @bread{}, @./Stew{8%servings}'],
		['4%servings', '', '@./Curry{}, @bread{}, @./Stew{}'],
		['2.5%servings', '', '@./Curry{}, @bread{}, @./Stew{2.5%servings}'],
		['2%kg', '', '@./Curry{}, @bread{}, @./Stew{2%kg}']
	])('takes the servings of a new dish for a dinner that has none: %s', async (amount, override, friday) => {
		const store = await setup({ ...recipes, 'Plans/2026-W50.menu': fridayMenu('@./Curry{}, @bread{}', '') });
		const stew = { kind: 'recipe' as const, path: 'Stew', quantity: parseQuantity(amount) };
		await addToPlan(store, alice, { date: '2026-12-11', label: 'Dinner' }, stew);
		expect(await store.readData('Plans/2026-W50.menu')).toBe(fridayMenu(friday, override));
	});

	it('takes the servings of a moved dish for a dinner that has none, also from a different week', async () => {
		const monday = '== Monday (2026-12-07) ==\n\nLunch: @./Stew{6%servings}, @tea{}\n\n';
		const store = await setup({
			...recipes,
			'Plans/2026-W50.menu': fridayMenu('@./Curry{}', '', monday),
			'Plans/2026-W51.menu': '== Monday (2026-12-14) ==\n\nLunch: @./Stew{3%servings}, @tea{}\n'
		});
		const friday = { date: '2026-12-11', label: 'Dinner' };
		await moveInPlan(store, alice, await referenceAt(store, '2026-12-07', 0, 0), friday);
		const moved = fridayMenu('@./Curry{6%servings}, @./Stew{6%servings}', overrideOf(6), monday.replace('@./Stew{6%servings}, ', ''));
		expect(await store.readData('Plans/2026-W50.menu')).toBe(moved);

		await moveInPlan(store, alice, await referenceAt(store, '2026-12-11', 0, 1), { date: '2026-12-16', label: 'Dinner' });
		const nextWeek = await readWeek(store, '2026-W51');
		expect(nextWeek.days.at(2)).toMatchObject({
			dinner: { servings: 6, changed: true },
			meals: [{ entries: [{ path: 'Stew', amountText: '6 servings', cookServings: 6 }] }]
		});
	});

	it('refuses a day outside the week and bad weeks', async () => {
		const store = await setup();
		await expect(setDinnerServings(store, alice, '2026-W50', '2026-12-14', 6)).rejects.toMatchObject({
			name: 'InputError',
			status: 400,
			message: '2026-12-14 is not in Week 50, 2026'
		});
		await expect(setDinnerServings(store, alice, '2026-W50', '2026-12-6', 6)).rejects.toMatchObject({ status: 400 });
		await expect(setDinnerServings(store, alice, 'week', null, 6)).rejects.toMatchObject({ status: 400 });
		expect(store.dataExists('Plans/2026-W50.menu')).toBe(false);
	});

	it('starts a new week with the servings of the latest earlier week, whatever order the folder lists', async () => {
		const store = await setup({
			...recipes,
			'Plans/2026-W46.menu': '---\ndinner servings: 5\n---\n',
			'Plans/2026-W47.menu': '---\ndinner servings: 4\n---\n',
			'Plans/2026-W48.menu': '---\ntitle: No default\n---\n',
			'Plans/2026-W51.menu': '---\ndinner servings: 8\n---\n',
			'Plans/notes.menu': '---\ndinner servings: 9\n---\n',
			'Plans/2026-W49.menu.bak': '---\ndinner servings: 9\n---\n'
		});
		expect(await servingsOf(store, '2026-W50')).toBe(4);
		expect(await servingsOf(store, '2026-W45')).toBeNull();

		const view = await readWeek(store, '2026-W50');
		expect(view).toMatchObject({ exists: false, dinnerServings: 4 });
		expect(view.days.at(0)?.dinner).toEqual({ servings: 4, changed: false });
		expect(store.dataExists('Plans/2026-W50.menu')).toBe(false);
		const week = await readWeek(store, '2026-W48');
		expect(week.dinnerServings).toBeNull();

		await addToPlan(store, alice, { date: '2026-12-08', label: 'Dinner' }, { kind: 'recipe', path: 'Stew', quantity: null });
		expect(await store.readData('Plans/2026-W50.menu')).toBe(
			'---\ntitle: Week 50, 2026\ndinner servings: 4\n---\n\n== Tuesday (2026-12-08) ==\n\nDinner: @./Stew{4%servings}\n'
		);

		await setDinnerServings(store, alice, '2026-W52', '2026-12-25', 10);
		expect(await store.readData('Plans/2026-W52.menu')).toBe(
			'---\ntitle: Week 52, 2026\ndinner servings: 8\ndinner servings by day:\n  2026-12-25: 10\n---\n\n'
		);
		{
			const store = await setup(recipes);
			await setDinnerServings(store, alice, '2026-W50', '2026-12-11', 6);
			expect(await store.readData('Plans/2026-W50.menu')).toBe(
				'---\ntitle: Week 50, 2026\ndinner servings by day:\n  2026-12-11: 6\n---\n\n'
			);
			const week = await readWeek(store, '2026-W50');
			expect(week.dinnerServings).toBeNull();
			expect(week.days.at(4)?.dinner).toEqual({ servings: 6, changed: true });
			expect(week.days.at(3)?.dinner).toEqual({ servings: null, changed: false });
		}
		{
			const names = ['2026-W40.menu', '2026-W41.menu', '2026-W47.menu', '2026-W45.menu'];
			const store = await setup(
				Object.fromEntries(names.map((name) => [`Plans/${name}`, `---\ndinner servings: ${name.slice(6, 8)}\n---\n`]))
			);
			vi.mocked(readdir).mockResolvedValueOnce(names as never);
			expect(await servingsOf(store, '2026-W49')).toBe(47);
		}
	});

	it('skips an earlier week menu that it cannot read when it looks for the dinner servings', async () => {
		const store = await setup({
			'Plans/2026-W46.menu': '---\ndinner servings: 5\n---\n',
			'Plans/2026-W47.menu': '---\ndinner servings: 4\nnotes: "\n---\n',
			'Plans/2026-W48.menu/note.txt': 'a folder, not a file'
		});
		vi.mocked(readdir).mockResolvedValueOnce(['2026-W46.menu', '2026-W47.menu', '2026-W48.menu', '2026-W49.menu'] as never);
		expect(await servingsOf(store, '2026-W50')).toBe(5);
	});
});

const lunch = (dishes: string) => ({ 'Plans/2026-W49.menu': `== Friday (2026-12-04) ==\n\nLunch: ${dishes}\n` });

describe('removing meals', () => {
	it.each([
		['a dish before it is gone', '@./Soup{}, @pie{}, @stew{}', '@pie{}, @stew{}'],
		['its amount changed', '@./Soup{2%servings}, @pie{}', '@./Soup{4%servings}, @pie{}'],
		['one of two equal dishes is gone', '@./Soup{}, @./Soup{}', '@./Soup{}'],
		['a second equal dish is there', '@./Soup{}', '@./Soup{}, @./Soup{}']
	])('refuses a change from an old view when %s', async (_case, before, after) => {
		const store = await setup(lunch(before));
		const ref = await referenceAt(store, '2026-12-04', 0, 0);
		const current = lunch(after)['Plans/2026-W49.menu'];
		await store.update(bob, (tx) => tx.write('Plans/2026-W49.menu', current, 'Change'));
		const gone = { status: 404, message: 'That dish is no longer planned' };
		await expect(removeFromPlan(store, alice, ref)).rejects.toMatchObject(gone);
		await expect(moveInPlan(store, alice, ref, { date: '2026-12-05', label: null })).rejects.toMatchObject(gone);
		expect(await store.readData('Plans/2026-W49.menu')).toBe(current);
	});

	it('ignores an equal dish on another date, and keeps an empty meal there', async () => {
		const store = await setup({
			'Plans/2026-W49.menu': '== Monday (2026-11-30) ==\n\nLunch:\n\n== Friday (2026-12-04) ==\n\nLunch: @./Soup{}\n'
		});
		const ref = await referenceAt(store, '2026-12-04', 0, 0);
		await addToPlan(store, bob, { date: '2026-12-01', label: 'Lunch' }, { kind: 'recipe', path: 'Soup', quantity: null });
		await removeFromPlan(store, alice, ref);
		expect(await store.readData('Plans/2026-W49.menu')).toContain(
			'== Monday (2026-11-30) ==\n\nLunch:\n\n== Tuesday (2026-12-01) ==\n\nLunch: @./Soup{}\n'
		);
	});

	it('refuses a dish that moved to another meal, and removes the chosen one of two equal dishes', async () => {
		const store = await setup({
			'Plans/2026-W49.menu': '== Friday (2026-12-04) ==\n\nLunch: @./Soup{}\n\nTea: @./Soup{}, @pie{}, @./Soup{}\n'
		});
		const inLunch = await referenceAt(store, '2026-12-04', 0, 0);
		await removeFromPlan(store, alice, await referenceAt(store, '2026-12-04', 1, 2));
		expect(await store.readData('Plans/2026-W49.menu')).toContain('Tea: @./Soup{}, @pie{}\n');
		await moveInPlan(store, bob, inLunch, { date: '2026-12-04', label: 'Brunch' });
		await expect(removeFromPlan(store, alice, inLunch)).rejects.toMatchObject({ status: 404 });
	});

	it('keeps the other sections of a date when it removes from the first one', async () => {
		const store = await setup({
			'Plans/2026-W49.menu': '== Friday (2026-12-04) ==\n@./Gone{}\n\n== Friday (2026-12-04) ==\nLunch: @./Soup{}\n'
		});
		await removeFromPlan(store, alice, await referenceAt(store, '2026-12-04', 0, 0));
		expect(await store.readData('Plans/2026-W49.menu')).toBe('== Friday (2026-12-04) ==\nLunch: @./Soup{}\n');
	});
});

describe('moving meals', () => {
	it('keeps the other text of the week menus', async () => {
		const friday = '== Friday == [- party -]\n> Grandma visits this week\n\nLunch: ';
		const store = await setup({ 'Plans/2026-W49.menu': `${friday}@./Soup with fresh bread, @rice\n` });
		await moveInPlan(store, alice, await referenceAt(store, '2026-12-04', 0, 0), { date: '2026-12-04', label: 'Dinner' });
		const left = `${friday}with fresh bread, @rice\n\nDinner: @./Soup{}\n`;
		expect(await store.readData('Plans/2026-W49.menu')).toBe(left);
		await moveInPlan(store, alice, await referenceAt(store, '2026-12-04', 1, 0), { date: '2026-12-08', label: null });
		expect(await store.readData('Plans/2026-W49.menu')).toBe(left.replace('\n\nDinner: @./Soup{}', ''));
	});

	it('keeps the heading of a day when its only dish goes to a different meal of that day', async () => {
		const store = await setup({ 'Plans/2026-W49.menu': '== friday ==\nLunch: @./Soup\n' });
		await moveInPlan(store, alice, await referenceAt(store, '2026-12-04', 0, 0), { date: '2026-12-04', label: 'Dinner' });
		expect(await store.readData('Plans/2026-W49.menu')).toBe('== friday ==\n\nDinner: @./Soup{}\n');
		await moveInPlan(store, alice, await referenceAt(store, '2026-12-04', 0, 0), { date: '2026-12-05', label: null });
		expect(await store.readData('Plans/2026-W49.menu')).toBe('== Saturday (2026-12-05) ==\n\n@./Soup{}\n');
	});

	const planned = '---\ntitle: Week 49, 2026\n---\n\n== Friday (2026-12-04) ==\n\nDinner: @Rice{}, @./Soup{}\n';

	it('moves within a week and to another week, and keeps the meal when the move cannot happen', async () => {
		const store = await setup({ 'Plans/2026-W49.menu': planned });
		await moveInPlan(store, alice, await referenceAt(store, '2026-12-04', 0, 0), { date: '2026-12-01', label: 'Lunch' });
		expect(await store.readData('Plans/2026-W49.menu')).toBe(
			'---\ntitle: Week 49, 2026\n---\n\n== Tuesday (2026-12-01) ==\n\nLunch: @Rice{}\n\n== Friday (2026-12-04) ==\n\nDinner: @./Soup{}\n'
		);
		await store.flush();
		expect(git(directoryOf(store), 'log', '-1', '--format=%s').trim()).toBe('Move Rice to Tuesday 2026-12-01');
		{
			const store = await setup({ 'Plans/2026-W49.menu': planned });
			await moveInPlan(store, alice, await referenceAt(store, '2026-12-04', 0, 1), { date: '2026-12-10', label: null });
			expect(await store.readData('Plans/2026-W49.menu')).toBe(
				'---\ntitle: Week 49, 2026\n---\n\n== Friday (2026-12-04) ==\n\nDinner: @Rice{}\n'
			);
			expect(await store.readData('Plans/2026-W50.menu')).toBe(
				'---\ntitle: Week 50, 2026\n---\n\n== Thursday (2026-12-10) ==\n\n@./Soup{}\n'
			);
		}
		{
			const store = await setup({ 'Plans/2026-W49.menu': planned });
			rmSync(path.join(directoryOf(store), 'Soup.cook'));
			await expect(
				moveInPlan(store, alice, await referenceAt(store, '2026-12-04', 0, 1), { date: '2026-12-10', label: null })
			).rejects.toMatchObject({ status: 404 });
			await expect(
				moveInPlan(store, alice, await referenceAt(store, '2026-12-04', 0, 1), { date: '2026-12-03', label: null })
			).rejects.toThrow('Soup does not exist');
			expect(await store.readData('Plans/2026-W49.menu')).toBe(planned);
		}
		{
			const store = await setup({ 'Plans/2026-W49.menu': planned });
			mkdirSync(path.join(directoryOf(store), 'Plans/2026-W50.menu'));
			expect(await readWeek(store, '2026-W49')).toMatchObject({ problem: null });
			const unreadable = await readWeek(store, '2026-W50');
			expect(unreadable).toMatchObject({ exists: true, previous: '2026-W49', dinnerServings: null, other: [] });
			expect(unreadable.problem).toMatch(/^Plans\/2026-W50\.menu cannot be read: EISDIR/v);
			expect(unreadable.days.flatMap(({ meals }) => meals)).toEqual([]);
			await expect(
				moveInPlan(store, alice, await referenceAt(store, '2026-12-04', 0, 0), { date: '2026-12-10', label: null })
			).rejects.toMatchObject({ status: 500, message: unreadable.problem });
			expect(await store.readData('Plans/2026-W49.menu')).toBe(planned);
		}
		{
			const store = await setup({ 'Plans/2026-W49.menu': planned });
			await expect(
				moveInPlan(store, alice, await referenceAt(store, '2026-12-04', 0, 0), { date: '2026-99-99', label: null })
			).rejects.toMatchObject({ status: 400 });
			expect(await store.readData('Plans/2026-W49.menu')).toBe(planned);
			expect(store.syncStatus().pendingChanges).toBe(0);
		}
		{
			const store = await setup({ 'Plans/2026-W49.menu': '== Monday (2026-11-30) ==\n@Rice{}\n\n== Friday (2026-12-04) ==\n@Beans{}\n' });
			const [rice, beans] = [await referenceAt(store, '2026-11-30', 0, 0), await referenceAt(store, '2026-12-04', 0, 0)];
			const { reached, release } = holdRead(store, 'Plans/2026-W49.menu');
			const first = moveInPlan(store, alice, rice, { date: '2026-12-01', label: null });
			await reached;
			const second = moveInPlan(store, alice, beans, { date: '2026-12-05', label: null });
			release();
			await Promise.all([first, second]);
			const week = await readWeek(store, '2026-W49');
			expect(week.days.map((d) => d.meals.flatMap((m) => m.entries.map((e) => e.name)))).toEqual([[], ['Rice'], [], [], [], ['Beans'], []]);
		}
	});
});

const fridayDinner = (dinner: string) => `== Friday (2026-12-04) ==\n\nDinner: ${dinner}\n`;

describe('a week menu that an edit would garble', () => {
	const file = 'Plans/2026-W49.menu';
	const soup = { kind: 'recipe' as const, path: 'Soup', quantity: null };
	const dinner = { date: '2026-12-04', label: 'Dinner' };

	async function expectRefusal(name: string, edit: Promise<void>): Promise<void> {
		await expect(edit).rejects.toMatchObject({
			name: 'StoreError',
			status: 409,
			message: `Sous did not change ${file}, because it could then not read the dish "${name}" correctly. Correct the text near that dish in git first. Look for a "{" without a "}", or a ":" or "=" behind a dish.`
		});
	}

	it('refuses to add or move a dish behind an open brace, and keeps the files', async () => {
		const text = fridayDinner('@./Stew{2');
		const monday = '== Monday (2026-12-07) ==\n\n@rice{}\n';
		const store = await setup({ [file]: text, 'Plans/2026-W50.menu': monday });
		await expectRefusal('Stew', addToPlan(store, alice, dinner, soup));
		await expectRefusal('Stew', moveInPlan(store, alice, await referenceAt(store, '2026-12-07', 0, 0), dinner));
		expect(await store.readData(file)).toBe(text);
		expect(await store.readData('Plans/2026-W50.menu')).toBe(monday);
	});

	it.each([
		['meal of', '@pie{} with rice: @rice{}'],
		['day of', '@pie{} = x\n\nLunch: @rice{}'],
		['amount of', '@rice @pie{} {2}']
	])('refuses to remove or move a dish when that changes the %s another dish', async (_case, dishes) => {
		const text = `== Friday ==\n\n${dishes}\n`;
		const store = await setup({ [file]: text });
		const { days } = await readWeek(store, '2026-W49');
		const { ref } = days[4]!.meals[0]!.entries.find(({ name }) => name === 'pie')!;
		await expectRefusal('rice', removeFromPlan(store, alice, ref));
		await expectRefusal('rice', moveInPlan(store, alice, ref, { date: '2026-12-08', label: null }));
		expect(await store.readData(file)).toBe(text);
		expect(store.dataExists('Plans/2026-W50.menu')).toBe(false);
	});

	it('refuses to remove a dish when other text then becomes a dish', async () => {
		const store = await setup({ [file]: fridayDinner('@rice, @@pie{}rice') });
		await expectRefusal('rice', removeFromPlan(store, alice, await referenceAt(store, '2026-12-04', 0, 1)));
	});

	it('refuses an item without a name that Sous can read back', async () => {
		const store = await setup();
		await expect(addToPlan(store, alice, dinner, { kind: 'ingredient', name: '?!', quantity: null })).rejects.toMatchObject({
			status: 400,
			message: 'Name what to add'
		});
	});

	it('adds a dish without a meal name to a meal with an empty name', async () => {
		const store = await setup({ [file]: '== Friday ==\n\n : @rice{}\n' });
		await addToPlan(store, alice, { ...dinner, label: null }, soup);
		expect(await store.readData(file)).toBe('== Friday ==\n\n : @rice{}, @./Soup{}\n');
	});

	it('accepts a name and an amount that Sous reads back in a shorter form', async () => {
		const store = await setup({
			[file]: '== Friday ==\n\nDINNER: @./Stew{ 3 % servings }, @rice\n',
			'Stew.cook': '---\nservings: 4\n---\n'
		});
		await addToPlan(store, alice, dinner, { kind: 'ingredient', name: 'Leftovers!', quantity: null });
		await setDinnerServings(store, alice, '2026-W49', null, 3);
		await setDinnerServings(store, alice, '2026-W49', '2026-12-04', 6);
		expect(await store.readData(file)).toContain('DINNER: @./Stew{6%servings}, @rice, @Leftovers!{}\n');
	});
});
