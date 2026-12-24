import { afterEach, expect, it, vi } from 'vitest';
import { load } from './+page.server';
import { call, storeWith } from './test-route';

afterEach(() => {
	vi.useRealTimers();
});

it('loads every recipe and folder, today and the current week', async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00Z') });
	const store = await storeWith({
		'Mains/Soup.cook': 'Boil @water{}.',
		'Plans/2026-W52.menu': '== Thursday ==\n\n@./Mains/Soup{}\n'
	});
	const locals = { app: { store, config: { plansDir: 'Plans' } } };
	expect(await call(load, { locals })).toMatchObject({
		recipes: [{ path: 'Mains/Soup' }],
		folders: ['Mains'],
		today: '2026-12-24',
		currentWeeks: { weeks: [{ week: '2026-W52', exists: true }], error: null }
	});
});
