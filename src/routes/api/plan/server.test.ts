import { expect, it } from 'vitest';
import { jsonOf, jsonRequest, lastCommit, storeWith, user } from '../../test-route';
import { POST } from './+server';

it('changes the week menu in the plans folder as the user', async () => {
	const store = await storeWith({ 'Pasta.cook': 'Cook @spaghetti{200%g}.\n' });
	const request = jsonRequest({ action: 'add', date: '2026-12-01', label: 'Dinner', path: 'Pasta' });
	expect(await jsonOf(POST, { locals: { app: { store, config: { plansDir: 'Menus' } }, user }, request })).toEqual({ ok: true });
	expect(await store.readData('Menus/2026-W49.menu')).toContain('Dinner: @./Pasta{}');
	expect(await lastCommit(store)).toMatch(/^Alice\|/v);
});
