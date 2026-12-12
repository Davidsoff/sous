import { afterEach, expect, it } from 'vitest';
import { seededStore } from '#lib/server/services/test-store.ts';
import { alice, git } from '#lib/server/test-helpers.ts';
import { GET, POST } from './+server';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function locals() {
	const seeded = await seededStore({ 'Soup.cook': 'Boil @water.\n' });
	cleanups.push(seeded.cleanup);
	return { app: { store: seeded.store }, user: { ...alice, groups: [] } };
}

it('reads the household settings and sets pantry subtraction', async () => {
	type Event = Parameters<typeof POST>[0];
	const event = { locals: await locals() };
	const before = await GET(event as unknown as Event);
	expect(await before.json()).toEqual({ household: { settings: { pantrySubtraction: 'show' }, error: null } });

	const request = new Request('http://sous.test/api/settings', {
		method: 'POST',
		body: JSON.stringify({ action: 'set-pantry-subtraction', mode: 'subtract' })
	});
	const after = await POST({ ...event, request } as unknown as Event);
	expect(await after.json()).toEqual({ household: { settings: { pantrySubtraction: 'subtract' }, error: null } });
	expect(git(event.locals.app.store.root, 'log', '-1', '--format=%an|%s').trim()).toBe('Alice|Turn on pantry subtraction');
});
