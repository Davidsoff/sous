import { expect, it } from 'vitest';
import { jsonOf, storeWith } from '../../../test-route';
import { GET } from './+server';

it('reads the week menu from the plans folder', async () => {
	const store = await storeWith({ 'Menus/2026-W53.menu': '== Thursday (2026-12-31) ==\n\nDinner: @rice\n' });
	const event = { params: { week: '2026-W53' }, locals: { app: { store, config: { plansDir: 'Menus' } } } };
	expect(await jsonOf(GET, event)).toMatchObject({ week: '2026-W53', days: { 3: { meals: [{ label: 'Dinner' }] } } });
});
