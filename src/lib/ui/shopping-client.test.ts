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

		const result = await client.send({ action: 'check', names: ['Milk'], checked: true });

		expect(result).toEqual(view('After the check-off'));
		expect(onView).toHaveBeenCalledExactlyOnceWith(view('After the check-off'));
		const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('/api/shopping');
		expect(init.method).toBe('POST');
		expect(JSON.parse(init.body as string)).toEqual({ action: 'check', names: ['Milk'], checked: true });
	});

	test('sends one change at a time, in order, and each response replaces the view', async () => {
		const replies = [Promise.withResolvers<Response>(), Promise.withResolvers<Response>()];
		const fetch = vi.fn(async (_url: string, _init?: RequestInit) => replies[fetch.mock.calls.length - 1].promise);
		vi.stubGlobal('fetch', fetch);
		const views: string[] = [];
		const client = new ShoppingClient({
			onView: (next) => {
				views.push(next.warnings[0]);
			}
		});

		const first = client.send({ action: 'check', names: ['Potatoes'], checked: true });
		const second = client.send({ action: 'check', names: ['Milk'], checked: true });
		await vi.waitFor(() => {
			expect(fetch).toHaveBeenCalledTimes(1);
		});
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(fetch).toHaveBeenCalledTimes(1);

		replies[0].resolve(Response.json(view('First view')));
		expect(await first).toEqual(view('First view'));
		await vi.waitFor(() => {
			expect(fetch).toHaveBeenCalledTimes(2);
		});
		expect(views).toEqual(['First view']);
		replies[1].resolve(Response.json(view('Second view')));
		expect(await second).toEqual(view('Second view'));
		expect(views).toEqual(['First view', 'Second view']);
		const bodies = fetch.mock.calls.map(([, init]) => JSON.parse(init?.body as string) as unknown);
		expect(bodies).toEqual([
			{ action: 'check', names: ['Potatoes'], checked: true },
			{ action: 'check', names: ['Milk'], checked: true }
		]);
	});

	test('a failed send gives its error, keeps the view, and does not stop the next send', async () => {
		const fetch = vi
			.fn<() => Promise<Response>>()
			.mockResolvedValueOnce(Response.json({ message: 'That item is no longer on the list' }, { status: 404 }))
			.mockResolvedValueOnce(Response.json(view('After the add')));
		vi.stubGlobal('fetch', fetch);
		const onView = vi.fn();
		const client = new ShoppingClient({ onView });

		const failed = client.send({ action: 'remove-items', names: ['milk'] });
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
