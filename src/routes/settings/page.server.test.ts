import { expect, it } from 'vitest';
import package_ from '../../../package.json' with { type: 'json' };
import { load } from './+page.server';

type Event = Parameters<typeof load>[0];

it('loads the aisle file, the AI model, the recipe count and the app version', async () => {
	const files: Record<string, string> = { 'config/aisle.conf': '[produce]\ntomato\n' };
	const store = { readData: async (path: string) => files[path] ?? '', list: () => [{ path: 'Soup' }, { path: 'Stew' }] };
	const locals = { app: { store, config: { llm: { model: 'openai:gpt-5' } } } };
	expect(await load({ locals } as unknown as Event)).toEqual({
		aisles: { text: '[produce]\ntomato\n', categories: [{ name: 'produce', items: [['tomato']] }] },
		aiModel: 'openai:gpt-5',
		recipeCount: 2,
		version: package_.version
	});
});
