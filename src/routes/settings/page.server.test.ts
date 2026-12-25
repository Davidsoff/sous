import { expect, it } from 'vitest';
import package_ from '../../../package.json' with { type: 'json' };
import { testPicnic } from '#lib/server/supermarket/test-picnic.ts';
import { call } from '../test-route';
import { load } from './+page.server';

it('loads the aisle file, the household settings, the supermarkets, the AI model, the recipe count and the app version', async () => {
	const files = new Map([
		['config/aisle.conf', '[produce]\ntomato\n'],
		['config/sous.toml', 'pantry_subtraction = "subtract"\nsupermarkets = ["albert-heijn"]\n']
	]);
	const store = { readData: async (path: string) => files.get(path), list: () => [{ path: 'Soup' }, { path: 'Stew' }] };
	expect(await call(load, { locals: { app: { store, picnic: await testPicnic(), config: { llm: { model: 'openai:gpt-5' } } } } })).toEqual({
		aisles: { text: '[produce]\ntomato\n', categories: [{ name: 'produce', items: [['tomato']] }] },
		household: { settings: { pantrySubtraction: 'subtract', supermarkets: ['albert-heijn'], preferOrganic: false }, error: null },
		supermarkets: [
			{ id: 'albert-heijn', name: 'Albert Heijn', on: true, hasReview: true },
			{ id: 'picnic', name: 'Picnic', on: false, hasReview: false }
		],
		picnic: { state: 'disconnected', problem: null },
		aiModel: 'openai:gpt-5',
		recipeCount: 2,
		version: package_.version
	});
});
