import { afterEach, describe, expect, it } from 'vitest';
import { seededStore } from '#lib/server/services/test-store.ts';
import { load } from './+page.server';
import type { PageData } from './$types';

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
	await cleanup?.();
	cleanup = null;
});

async function event(week: string) {
	const seeded = await seededStore({
		'Mains/Pasta.cook': '---\ntitle: Pasta\nservings: 2\ntags: [quick]\n---\nCook @spaghetti{200%g}.\n',
		'Plans/2026-W49.menu': '== Tuesday (2026-12-01) ==\n\nDinner: @./Mains/Pasta{4%servings}\n'
	});
	cleanup = seeded.cleanup;
	return { params: { week }, locals: { app: { store: seeded.store, config: { plansDir: 'Plans' } } } } as unknown as Parameters<
		typeof load
	>[0];
}

describe('/plan/[week]', () => {
	it('loads the week, the recipes to choose from and today', async () => {
		const data = (await load(await event('2026-W49'))) as PageData;
		expect(data.view.week).toBe('2026-W49');
		expect(data.view.days[1].meals[0]).toMatchObject({ label: 'Dinner', entries: [{ path: 'Mains/Pasta', title: 'Pasta', found: true }] });
		expect(data.recipes).toEqual([
			{ path: 'Mains/Pasta', title: 'Pasta', folder: 'Mains', image: null, servings: 2, tags: ['quick'], ingredients: ['spaghetti'] }
		]);
		expect(data.today).toMatch(/^\d{4}-\d{2}-\d{2}$/v);
	});

	it('refuses a week that does not exist', async () => {
		const e = await event('2025-W53');
		let thrown: unknown;
		try {
			await load(e);
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toMatchObject({ name: 'InputError', status: 400 });
		expect(thrown).toMatchObject({ message: '"week" must be a week that exists, like 2026-W49' });
	});
});
