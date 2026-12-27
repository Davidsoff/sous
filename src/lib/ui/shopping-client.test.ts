import { afterEach, describe, expect, test, vi } from 'vitest';
import type { ShoppingView } from '../cooklang/shopping-view';
import { ShoppingClient } from './shopping-client';

afterEach(() => {
	vi.unstubAllGlobals();
});

const view = (warning: string): ShoppingView => ({ entries: [], aisles: [], atHome: [], inBasket: [], missing: [], warnings: [warning] });

const entry = (ref: string) => {
	return {
		ref,
		kind: 'recipe' as const,
		path: 'Soup',
		label: 'Soup',
		quantity: null,
		amount: null,
		found: true,
		readable: true
	};
};

describe('ShoppingClient', () => {
	test('posts a change and gives the view of the response to the page, and a failed send does not stop the next send', async () => {
		const fetch = vi
			.fn<() => Promise<Response>>()
			.mockResolvedValueOnce(Response.json(view('After the check-off')))
			.mockResolvedValueOnce(Response.json({ message: 'That item is no longer on the list' }, { status: 404 }))
			.mockResolvedValueOnce(Response.json(view('After the add')));
		vi.stubGlobal('fetch', fetch);
		const onView = vi.fn();
		const client = new ShoppingClient({ onView, view: () => view('Now') });

		const result = await client.send({ action: 'check', key: 'milk', checked: true });

		expect(result).toEqual(view('After the check-off'));
		expect(onView).toHaveBeenCalledExactlyOnceWith(view('After the check-off'));
		const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('/api/shopping');
		expect(init.method).toBe('POST');
		expect(JSON.parse(init.body as string)).toEqual({ action: 'check', key: 'milk', checked: true });

		const failed = client.send({ action: 'remove-loose-item', key: 'milk' });
		const next = client.send({ action: 'add-items', items: ['eggs'] });
		await expect(failed).rejects.toThrow('That item is no longer on the list');
		expect(await next).toEqual(view('After the add'));
		expect(fetch).toHaveBeenCalledTimes(3);
		expect(onView).toHaveBeenCalledTimes(2);
		expect(onView).toHaveBeenLastCalledWith(view('After the add'));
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
			},
			view: () => view('Now')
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

	test('sends the newest ref of a list entry when a change waited for an update of it, and leaves a ref on the list alone', async () => {
		let shown: ShoppingView = { ...view(''), entries: [entry('two')] };
		const replies = ['four', 'six', 'two', 'eight'].values();
		const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
			const { value: updated } = replies.next();
			return Response.json(updated === undefined ? view('Removed') : { ...view(''), entries: [entry(updated)], updatedRef: updated });
		});
		vi.stubGlobal('fetch', fetch);
		const onView = vi.fn((next: ShoppingView) => {
			shown = next;
		});
		const client = new ShoppingClient({ onView, view: () => shown });
		const sentReferences = () => fetch.mock.calls.splice(0).map(([, init]) => (JSON.parse(init.body as string) as { ref: string }).ref);
		const update = (ref: string) => client.send({ action: 'update', ref, quantity: 1 });

		await Promise.all([update('two'), update('two')]);
		expect(sentReferences()).toEqual(['two', 'four']);
		expect(onView).toHaveBeenLastCalledWith({ ...view(''), entries: [entry('six')] });

		// The amount goes back to the first one, so "two" is on the list again.
		await update('six');
		await update('two');
		expect(sentReferences()).toEqual(['six', 'two']);

		await client.send({ action: 'remove', ref: 'four' });
		await client.send({ action: 'remove', ref: 'gone' });
		expect(sentReferences()).toEqual(['eight', 'gone']);
	});
});
