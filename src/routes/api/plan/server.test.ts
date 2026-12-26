import { afterEach, expect, it, vi } from 'vitest';
import { jsonOf, jsonRequest, lastCommit, storeWith, user } from '../../test-route';
import { GET, POST } from './+server';

afterEach(() => vi.useRealTimers());

it('reads the current week, and changes a week menu in the plans folder as the user', async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00Z') });
	const store = await storeWith({ 'Pasta.cook': 'Cook @spaghetti{200%g}.\n' });
	const locals = { app: { store, config: { plansDir: 'Menus' } }, user };
	expect(await jsonOf(GET, { locals })).toMatchObject({ weeks: [{ exists: false }], error: null });
	const request = jsonRequest({ action: 'add', date: '2026-12-01', label: 'Dinner', path: 'Pasta' });
	expect(await jsonOf(POST, { locals, request })).toEqual({ ok: true });
	expect(await store.readData('Menus/2026-W49.menu')).toContain('Dinner: @./Pasta{}');
	expect(await lastCommit(store)).toMatch(/^Alice\|/v);
});
