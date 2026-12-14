import { afterEach, describe, expect, it } from 'vitest';
import { messageFor, statusFor } from '#lib/server/errors.ts';
import { seededStore } from '#lib/server/services/test-store.ts';
import { GET } from './+server';

type Event = Parameters<typeof GET>[0];

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
	await cleanup?.();
	cleanup = null;
});

async function event(rev: string | null) {
	const seeded = await seededStore({ 'Pasta.cook': 'Boil @water{1%l}.\n' });
	cleanup = seeded.cleanup;
	await seeded.store.repo.commit('Pasta', { name: 'Alice', email: 'alice@test' });
	const url = new URL('http://sous.test/api/history/Pasta');
	if (rev !== null) url.searchParams.set('rev', rev);
	const head = (await seeded.store.repo.head())!;
	return { head, event: { params: { path: 'Pasta' }, url, locals: { app: { store: seeded.store } } } as unknown as Event };
}

describe('GET /api/history/[...path]', () => {
	it('lists the history and reads an old version', async () => {
		const { head, event: list } = await event(null);
		const listed = await GET(list);
		const { history } = (await listed.json()) as { history: { hash: string }[] };
		expect(history.map((entry) => entry.hash)).toEqual([head]);
		const read = { ...list, url: new URL(`http://sous.test/api/history/Pasta?rev=${head}`) } as Event;
		const response = await GET(read);
		const version = (await response.json()) as { text: string; parsed: { ingredients: { name: string }[] } };
		expect(version.text).toBe('Boil @water{1%l}.\n');
		expect(version.parsed.ingredients[0].name).toBe('water');
	});

	it.each([
		['HEAD~1', 'That is not a version hash'],
		['0123456789abcdef0123456789abcdef01234567', 'This version of the recipe does not exist']
	])('answers 400 for the revision %s', async (rev, message) => {
		const { event: read } = await event(rev);
		let thrown: unknown;
		try {
			thrown = await GET(read);
		} catch (error) {
			thrown = error;
		}
		expect(statusFor(thrown)).toBe(400);
		expect(messageFor(thrown)).toBe(message);
	});
});
