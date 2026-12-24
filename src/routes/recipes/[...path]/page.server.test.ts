import { afterEach, expect, it, vi } from 'vitest';
import { call, storeWith } from '../../test-route';
import { load } from './+page.server';

afterEach(() => {
	vi.useRealTimers();
});

it('loads the recipe with the servings asked for in the link, today and the current week', async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00Z') });
	const store = await storeWith({
		'Mains/Soup.cook': 'Boil @water{}.',
		'Plans/2026-W52.menu': '== Thursday ==\n\n@./Mains/Soup{}\n'
	});
	const event = (search: string) => {
		return {
			locals: { app: { store, config: { plansDir: 'Plans' } } },
			params: { path: 'Mains/Soup' },
			url: new URL(`http://x/recipes/Mains/Soup${search}`)
		};
	};
	expect(await call(load, event('?servings=6'))).toMatchObject({
		path: 'Mains/Soup',
		text: 'Boil @water{}.',
		parsed: { sections: [{}] },
		summary: { path: 'Mains/Soup', title: 'Soup' },
		servings: 6,
		today: '2026-12-24',
		currentWeeks: { weeks: [{ week: '2026-W52', exists: true }], error: null }
	});
	expect(await call(load, event('?servings=lots'))).toMatchObject({ servings: null });
});
