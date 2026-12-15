import { expect, it } from 'vitest';
import { call } from '../test-route';
import { GET } from './+server';

it('answers ok and is never cached', async () => {
	const response = await call(GET, {});
	expect(response.status).toBe(200);
	expect(await response.text()).toBe('ok');
	expect(response.headers.get('cache-control')).toBe('no-store');
});
