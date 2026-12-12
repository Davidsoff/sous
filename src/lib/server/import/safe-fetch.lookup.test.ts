import { expect, it, vi } from 'vitest';
import { guardedLookup } from './safe-fetch';

vi.mock('node:dns', () => {
	return {
		lookup: (_hostname: string, _options: unknown, callback: (error: null, addresses: unknown[]) => void) => {
			callback(null, []);
		}
	};
});

it('answers without an address when DNS gives none', async () => {
	const answer = await new Promise<unknown[]>((resolve) => {
		guardedLookup(false)('example.com', { all: false }, (...arguments_) => {
			resolve(arguments_);
		});
	});
	expect(answer).toEqual([null, undefined, undefined]);
});
