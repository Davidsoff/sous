import { expect, it } from 'vitest';
import package_ from '../../../package.json' with { type: 'json' };
import { call } from '../test-route';
import { load } from './+page.server';

it('loads the aisle file, pantry subtraction, the AI model, the recipe count and the app version', async () => {
	const files: Record<string, string> = {
		'config/aisle.conf': '[produce]\ntomato\n',
		'config/sous.toml': 'pantry_subtraction = "subtract"\n'
	};
	const store = { readData: async (path: string) => files[path], list: () => [{ path: 'Soup' }, { path: 'Stew' }] };
	expect(await call(load, { locals: { app: { store, config: { llm: { model: 'openai:gpt-5' } } } } })).toEqual({
		aisles: { text: '[produce]\ntomato\n', categories: [{ name: 'produce', items: [['tomato']] }] },
		household: { settings: { pantrySubtraction: 'subtract' }, error: null },
		aiModel: 'openai:gpt-5',
		recipeCount: 2,
		version: package_.version
	});
});
