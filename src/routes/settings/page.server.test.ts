import { expect, it } from 'vitest';
import package_ from '../../../package.json' with { type: 'json' };
import { load } from './+page.server';

type LoadEvent = Parameters<typeof load>[0];

function loadEvent(files: Record<string, string>): LoadEvent {
	const store = { readData: async (path: string) => files[path] ?? '', list: () => [{ path: 'Soup' }, { path: 'Stew' }] };
	return { locals: { app: { store, config: { llm: { model: 'openai:gpt-5' } } } } } as unknown as LoadEvent;
}

it('loads the aisle file, pantry subtraction, the AI model, the recipe count and the app version', async () => {
	const files: Record<string, string> = {
		'config/aisle.conf': '[produce]\ntomato\n',
		'config/sous.toml': 'pantry_subtraction = "subtract"\n'
	};
	expect(await load(loadEvent(files))).toEqual({
		aisles: { text: '[produce]\ntomato\n', categories: [{ name: 'produce', items: [['tomato']] }] },
		household: { settings: { pantrySubtraction: 'subtract' }, error: null },
		aiModel: 'openai:gpt-5',
		recipeCount: 2,
		version: package_.version
	});
});

it('loads show when the household settings file is missing', async () => {
	expect(await load(loadEvent({}))).toMatchObject({ household: { settings: { pantrySubtraction: 'show' }, error: null } });
});
