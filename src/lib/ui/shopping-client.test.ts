import { afterEach, describe, expect, test, vi } from 'vitest';
import type { ShoppingView } from '../cooklang/shopping-view';
import { ShoppingClient } from './shopping-client';

afterEach(() => {
	vi.unstubAllGlobals();
});

const view = (warning: string): ShoppingView => ({ entries: [], aisles: [], atHome: [], missing: [], warnings: [warning] });

describe('ShoppingClient', () => {
	test('posts a change and gives the view of the response to the page', async () => {
		const fetch = vi.fn(async () => Response.json(view('After the check-off')));
		vi.stubGlobal('fetch', fetch);
		const onView = vi.fn();
		const client = new ShoppingClient({ onView });

		const result = await client.send({ action: 'check', key: 'milk', checked: true });

		expect(result).toEqual(view('After the check-off'));
		expect(onView).toHaveBeenCalledExactlyOnceWith(view('After the check-off'));
		const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('/api/shopping');
		expect(init.method).toBe('POST');
		expect(JSON.parse(init.body as string)).toEqual({ action: 'check', key: 'milk', checked: true });
	});

	test('a failed send gives its error, keeps the view, and does not stop the next send', async () => {
		const fetch = vi
			.fn<() => Promise<Response>>()
			.mockResolvedValueOnce(Response.json({ message: 'That item is no longer on the list' }, { status: 404 }))
			.mockResolvedValueOnce(Response.json(view('After the add')));
		vi.stubGlobal('fetch', fetch);
		const onView = vi.fn();
		const client = new ShoppingClient({ onView });

		const failed = client.send({ action: 'remove-loose-item', key: 'milk' });
		const next = client.send({ action: 'add-items', items: ['eggs'] });

		await expect(failed).rejects.toThrow('That item is no longer on the list');
		expect(await next).toEqual(view('After the add'));
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(onView).toHaveBeenCalledExactlyOnceWith(view('After the add'));
	});

	test('is busy until every send and task has finished, and runs other tasks in the same order', async () => {
		const reply = Promise.withResolvers<Response>();
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => reply.promise)
		);
		const steps: string[] = [];
		const client = new ShoppingClient({
			onView: () => {
				steps.push('view');
			}
		});
		expect(client.busy).toBe(false);

		const send = client.send({ action: 'clear' });
		const refresh = client.run(async () => {
			steps.push('refresh');
			throw new Error('Offline');
		});
		expect(client.busy).toBe(true);
		reply.resolve(Response.json(view('Cleared')));
		await send;
		expect(client.busy).toBe(true);
		await expect(refresh).rejects.toThrow('Offline');
		expect(steps).toEqual(['view', 'refresh']);
		expect(client.busy).toBe(false);
	});
});
