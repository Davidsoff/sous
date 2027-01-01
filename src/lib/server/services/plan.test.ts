import { afterEach, describe, expect, it } from 'vitest';
import type { RecipeStore } from '../store';
import { readCurrentWeeks, readWeek } from './plan';
import { seededStore } from './test-store';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function setup(files: Record<string, string> = {}): Promise<RecipeStore> {
	const seeded = await seededStore({ 'Soup.cook': 'Boil @water.\n', ...files });
	cleanups.push(seeded.cleanup);
	return seeded.store;
}

describe('plan view', () => {
	it('shows an empty week', async () => {
		const store = await setup();
		const week = await readWeek(store, '2026-W49');
		expect(week).toMatchObject({
			week: '2026-W49',
			file: 'Plans/2026-W49.menu',
			exists: false,
			previous: '2026-W48',
			next: '2026-W50',
			other: []
		});
		expect(week.days.map((d) => [d.date, d.name, d.meals.length])).toEqual([
			['2026-11-30', 'Monday', 0],
			['2026-12-01', 'Tuesday', 0],
			['2026-12-02', 'Wednesday', 0],
			['2026-12-03', 'Thursday', 0],
			['2026-12-04', 'Friday', 0],
			['2026-12-05', 'Saturday', 0],
			['2026-12-06', 'Sunday', 0]
		]);
		const week2 = await readWeek(store, '2027-W01');
		expect(week2.previous).toBe('2026-W53');
	});

	it('reads each week that is the current week in some time zone', async () => {
		const store = await setup({
			'Plans/2026-W52.menu': '== Thursday ==\n\nDinner: @./Soup{}\n',
			'Plans/2026-W53.menu': '== Monday ==\n\n@rice{}\n'
		});
		const planned = async (now: string) => {
			const { weeks, error } = await readCurrentWeeks(store, new Date(now));
			return { error, weeks: weeks.map(({ week, days }) => [week, days.filter((day) => day.meals.length > 0).map((day) => day.date)]) };
		};
		const [week52, week53] = [
			['2026-W52', ['2026-12-24']],
			['2026-W53', ['2026-12-28']]
		];
		expect(await planned('2026-12-24T12:00:00Z')).toEqual({ error: null, weeks: [week52] });
		// Monday starts first at UTC+14 and last at UTC-12.
		expect(await planned('2026-12-27T09:59:00Z')).toEqual({ error: null, weeks: [week52] });
		expect(await planned('2026-12-27T10:00:00Z')).toEqual({ error: null, weeks: [week52, week53] });
		expect(await planned('2026-12-28T11:59:00Z')).toEqual({ error: null, weeks: [week52, week53] });
		expect(await planned('2026-12-28T12:00:00Z')).toEqual({ error: null, weeks: [week53] });
	});

	it.each([
		['the Plans folder', { Plans: 'a file, not a folder' }, 'Plans cannot be read: ENOTDIR'],
		// Sous finds a folder with the name of the week file, and it cannot read that.
		['the week file', { 'Plans/2026-W52.menu/note.txt': 'a folder, not a file' }, 'Plans/2026-W52.menu cannot be read: EISDIR']
	])('says why it cannot read a current week: %s', async (_case, files, problem) => {
		const store = await setup(files);
		const { weeks, error } = await readCurrentWeeks(store, new Date('2026-12-20T11:00:00Z'));
		expect(weeks).toEqual([]);
		expect(error).toContain(problem);
	});

	it('gives the text and the servings of the Cook link for each dish, by the amount on the dish', async () => {
		const store = await setup({
			'Stew.cook': '---\nservings: 4\n---\nCook @beef{500%g}.\n',
			'Stock.cook': '---\nservings: 4\nyield: 1 l\n---\nBoil @bones{1%kg}.\n',
			'Plans/2026-W50.menu':
				'---\ndinner servings: 3\n---\n== Friday ==\nDinner: @./Stew{8%servings}, @./Stew{}, @./Stock{2%l}, @./Soup{2}, @./Soup{2%servings}, @./Gone{2}, @./Gone{2%l}, @bread{2%kg}\n'
		});
		const { days } = await readWeek(store, '2026-W50');
		expect(
			days
				.at(4)
				?.meals.at(0)
				?.entries.map((entry) => [entry.name, entry.amountText, entry.cookServings])
		).toEqual([
			['Stew', '8 servings', 8],
			['Stew', '4 servings', null],
			['Stock', '2 l', 8],
			['Soup', '× 2', null],
			['Soup', '2 servings', null],
			['Gone', '× 2', null],
			['Gone', '2 l', null],
			['bread', '2 kg', null]
		]);
	});
});
