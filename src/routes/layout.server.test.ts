import { describe, expect, it } from 'vitest';
import { load } from './+layout.server';

type Event = Parameters<typeof load>[0];

function event(textModel: object | null) {
	const sync = { remote: true, lastSync: null, lastError: null, pendingChanges: 3, syncing: false };
	const locals = {
		user: { id: 'ada', name: 'Ada Lovelace', email: 'ada@example.com', groups: ['cooks'] },
		app: { importer: { textModel }, store: { syncStatus: () => sync } }
	};
	return { locals } as unknown as Event;
}

describe('root layout load', () => {
	it('passes the user, AI availability and sync status to every page', async () => {
		expect(await load(event({ modelId: 'claude' }))).toEqual({
			user: { name: 'Ada Lovelace', email: 'ada@example.com' },
			aiEnabled: true,
			sync: { remote: true, lastSync: null, lastError: null, pendingChanges: 3, syncing: false }
		});
	});

	it('turns AI off without a model', async () => {
		expect(await load(event(null))).toMatchObject({ aiEnabled: false });
	});
});
