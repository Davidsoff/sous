import { afterEach, describe, expect, it, vi } from 'vitest';
import { load } from './+layout.server';
import { call, storeWith } from './test-route';

afterEach(() => {
	vi.useRealTimers();
});

const sync = { remote: false, lastSync: null, lastError: null, pendingChanges: 0, syncing: false };

async function event(textModel: object | null, files: Record<string, string> = {}) {
	const store = await storeWith(files);
	const depends = vi.fn();
	const read = vi.fn();
	const recorded = new Proxy({}, { get: (_target, key) => read(key) as unknown });
	const locals = {
		user: { id: 'ada', name: 'Ada Lovelace', email: 'ada@example.com', groups: ['cooks'] },
		app: { importer: { textModel }, store, config: { plansDir: 'Plans' } }
	};
	return { locals, depends, read, route: recorded, params: recorded };
}

describe('root layout load', () => {
	it('passes the user, AI availability, sync status, today and the current week to every page', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00Z') });
		const files = { 'Soup.cook': 'Boil @water{}.', 'Plans/2026-W52.menu': '== Thursday ==\n\nDinner: @./Soup{}\n' };
		const data = await call(load, await event({ modelId: 'claude' }, files));
		expect(data).toEqual({
			user: { name: 'Ada Lovelace', email: 'ada@example.com' },
			aiEnabled: true,
			sync,
			today: '2026-12-24',
			currentWeeks: { weeks: [expect.objectContaining({ week: '2026-W52', exists: true })], error: null }
		});
	});

	it('reruns when a page refreshes only the sync status and when the user goes to another page', async () => {
		const parts = await event(null);
		await call(load, parts);
		expect(parts.depends).toHaveBeenCalledExactlyOnceWith('sous:sync');
		// SvelteKit reruns a load when the route or the parameter that it reads changes.
		expect(parts.read.mock.calls).toEqual([['id'], ['path']]);
	});

	it('turns AI off without a model, and loads when it cannot read the week menu', async () => {
		expect(await call(load, await event(null, { Plans: 'a file, not a folder' }))).toMatchObject({
			aiEnabled: false,
			currentWeeks: { weeks: [], error: expect.stringContaining('ENOTDIR') as string }
		});
	});
});
