import { expect, it } from 'vitest';
import { load } from './+page.server';

type Event = Parameters<typeof load>[0];

function event(search = '') {
	const locals = { app: { store: { folders: () => ['Mains'] }, config: { maxImageBytes: 1024 } } };
	return { locals, url: new URL(`http://x/new${search}`) } as unknown as Event;
}

it('loads the folders, the photo limit and whether to open an import draft', async () => {
	expect(await load(event())).toEqual({ folders: ['Mains'], maxImageBytes: 1024, draft: false });
	expect(await load(event('?draft=1'))).toMatchObject({ draft: true });
	expect(await load(event('?draft=yes'))).toMatchObject({ draft: false });
});
