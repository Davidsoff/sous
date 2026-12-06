import { describe, expect, it, vi } from 'vitest';
import { load } from './+page.server';

type Event = Parameters<typeof load>[0];

const entry = { hash: 'abc1234def', author: 'Ada', email: 'ada@example.com', date: '2026-12-01T09:00:00Z', message: 'Update Mains/Soup' };

function event(path: string) {
	const recipe = { text: 'Boil @water{}.', parsed: { meta: { title: 'Soup' } }, summary: { path: 'Mains/Soup', title: 'Tomato soup' } };
	const store = { get: async (p: string) => (p === 'Mains/Soup' ? recipe : null), history: vi.fn(async () => [entry]) };
	return { event: { locals: { app: { store } }, params: { path } } as unknown as Event, store };
}

describe('history page load', () => {
	it('loads the recipe and its versions', async () => {
		const { event: e, store } = event('Mains/Soup');
		expect(await load(e)).toEqual({ path: 'Mains/Soup', title: 'Tomato soup', text: 'Boil @water{}.', history: [entry] });
		expect(store.history).toHaveBeenCalledWith('Mains/Soup');
	});

	it('answers 404 for a recipe that does not exist', async () => {
		const { event: e, store } = event('Nope');
		await expect(load(e)).rejects.toMatchObject({ status: 404, body: { message: 'Nope does not exist' } });
		expect(store.history).not.toHaveBeenCalled();
	});
});
