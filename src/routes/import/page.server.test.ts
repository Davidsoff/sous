import { expect, it } from 'vitest';
import { load } from './+page.server';

type Event = Parameters<typeof load>[0];

const event = (search = '') => ({ url: new URL(`https://sous.example/import${search}`) }) as unknown as Event;

it('loads the shared address and the origin for the bookmarklet', async () => {
	expect(await load(event())).toEqual({ sharedUrl: null, origin: 'https://sous.example' });
	expect(await load(event('?url=https%3A%2F%2Frecipes.example%2Fpie'))).toMatchObject({ sharedUrl: 'https://recipes.example/pie' });
	expect(await load(event('?text=Look%20https%3A%2F%2Fa.example%2Fb'))).toMatchObject({ sharedUrl: 'https://a.example/b' });
});
