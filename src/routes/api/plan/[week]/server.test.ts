import { afterEach, describe, expect, it } from 'vitest';
import { seededStore } from '#lib/server/services/test-store.ts';
import { GET } from './+server';

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
	await cleanup?.();
	cleanup = null;
});

async function event(week: string) {
	const seeded = await seededStore({ 'Plans/2026-W53.menu': '== Thursday (2026-12-31) ==\n\nDinner: @rice\n' });
	cleanup = seeded.cleanup;
	return { params: { week }, locals: { app: { store: seeded.store, config: { plansDir: 'Plans' } } } } as unknown as Parameters<
		typeof GET
	>[0];
}

describe('GET /api/plan/[week]', () => {
	it('reads a week that exists', async () => {
		const response = await GET(await event('2026-W53'));
		const view = (await response.json()) as { week: string; days: { meals: { label: string }[] }[] };
		expect(view.week).toBe('2026-W53');
		expect(view.days[3].meals[0].label).toBe('Dinner');
	});

	it.each(['2026-W00', '2026-W54', '2026-W99', '2025-W53'])('refuses %s with status 400', async (week) => {
		let thrown: unknown;
		try {
			await GET(await event(week));
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toMatchObject({ name: 'InputError', status: 400 });
		expect(thrown).toMatchObject({ message: '"week" must be a week that exists, like 2026-W49' });
	});
});
