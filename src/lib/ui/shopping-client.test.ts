import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { shoppingItem } from '../../test/fixtures/shopping-item';
import type { ShoppingView } from '../cooklang/shopping-view';
import { ShoppingClient, type ShoppingChange } from './shopping-client';

const kit = vi.hoisted(() => ({ refresh: vi.fn(async () => {}) }));
vi.mock('./kit', () => kit);

// Each request waits for its answer in here.
let requests: { url: string; change: ShoppingChange; answer: (answer: ShoppingView | number) => Promise<void> }[] = [];

beforeEach(() => {
	requests = [];
	const fetch = vi.fn(async (url: string, init: RequestInit) => {
		const { promise, resolve } = Promise.withResolvers<Response>();
		const answer = async (body: ShoppingView | number) => {
			resolve(typeof body === 'number' ? Response.json({ message: `Status ${String(body)}` }, { status: body }) : Response.json(body));
			await nextTask();
		};
		requests.push({ url, change: JSON.parse(init.body as string) as ShoppingChange, answer });
		return promise;
	});
	vi.stubGlobal('fetch', fetch);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

const view = (extra: Partial<ShoppingView> = {}): ShoppingView => {
	return {
		entries: [],
		aisles: [],
		atHome: [],
		inBasket: [],
		missing: [],
		warnings: [],
		...extra
	};
};

// "Milk+" is a checked item.
const list = (...names: string[]): ShoppingView => {
	const items = names.map((name) => shoppingItem(name.replace('+', ''), { checked: name.endsWith('+') }));
	return view({ aisles: [{ name: 'Dairy', items }] });
};

const names = (shown: ShoppingView) => {
	const items = [...shown.aisles.flatMap((aisle) => aisle.items), ...shown.atHome, ...shown.inBasket];
	return items.map(({ name, checked }) => `${name}${checked ? '+' : ''}`).join(' ');
};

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

function start(loaded: ShoppingView) {
	const page = { loaded };
	const errors: string[] = [];
	const onChange = vi.fn<(view: ShoppingView) => void>();
	const onRefreshError = vi.fn();
	const client = new ShoppingClient({ loaded: () => page.loaded, onChange, onRefreshError });
	const send = (change: ShoppingChange) => {
		void client.send(change).catch((error: unknown) => {
			errors.push((error as Error).message);
		});
	};
	const check = (key: string, checked: boolean) => {
		send({ action: 'check', key, checked });
	};
	// What the page got last must be the same as what the client shows.
	const shown = () => {
		expect(onChange.mock.lastCall).toEqual([client.view]);
		return names(client.view);
	};
	return { client, page, errors, onChange, onRefreshError, send, check, shown };
}

describe('ShoppingClient', () => {
	test('sends one change at a time, and shows only a check-off before the answer, in each part of the list', async () => {
		const loaded = view({
			aisles: [{ name: 'Dairy', items: [shoppingItem('Milk'), shoppingItem('Eggs')] }],
			atHome: [shoppingItem('Salt')],
			inBasket: [shoppingItem('Rice')]
		});
		const { client, send, check, shown, onChange, errors } = start(loaded);
		expect(client.view).toEqual(loaded);
		expect(client.busy).toBe(false);
		check('milk', true);
		check('salt', true);
		check('rice', true);
		expect(shown()).toBe('Milk+ Eggs Salt+ Rice+');
		onChange.mockClear();
		send({ action: 'clear' });
		expect(onChange).not.toHaveBeenCalled();
		await nextTask();
		expect(requests).toMatchObject([{ url: '/api/shopping', change: { action: 'check', key: 'milk', checked: true } }]);
		await requests[0]!.answer(500);
		expect(shown()).toBe('Milk Eggs Salt+ Rice+');
		await requests[1]!.answer(loaded);
		await requests[2]!.answer(loaded);
		expect(client.view).toEqual(loaded);
		expect(client.busy).toBe(true);
		await requests[3]!.answer(view({ warnings: ['Cleared'] }));
		expect(client.view).toEqual(view({ warnings: ['Cleared'] }));
		expect(requests[3]!.change).toEqual({ action: 'clear' });
		expect(errors).toEqual(['Status 500']);
		expect(client.busy).toBe(false);
	});

	test('shows the last tap on an item until its own answer arrives', async () => {
		const { check, send, shown } = start(list('Milk', 'Eggs'));
		check('milk', true);
		check('milk', false);
		check('eggs', true);
		send({ action: 'remove-checked' });
		check('milk', true);
		await nextTask();
		const answers = [
			[list('Milk+', 'Eggs'), 'Milk+ Eggs+'],
			[list('Milk', 'Eggs'), 'Milk+ Eggs+'],
			[list('Milk', 'Eggs+', 'Jam+'), 'Milk+ Eggs+ Jam+'],
			// The item leaves the list, and comes back with the answer to its tap.
			[list('Eggs+'), 'Eggs+'],
			[list('Milk+', 'Eggs'), 'Milk+ Eggs']
		] as const;
		for (const [index, [answer, expected]] of answers.entries()) {
			await requests[index]!.answer(answer);
			expect(shown(), `answer ${String(index)}`).toBe(expected);
		}
	});

	test('takes away the mark of a failed check-off, but not of a later tap that waits, and loads the list again after the changes that wait', async () => {
		const { client, page, check, shown, errors, onRefreshError } = start(list('Milk'));
		const offline = new Error('Failed to fetch');
		kit.refresh.mockRejectedValueOnce(offline).mockImplementation(async () => {
			page.loaded = list('Milk', 'Bread');
		});
		check('milk', true);
		check('milk', false);
		check('milk', true);
		await nextTask();
		await requests[0]!.answer(500);
		expect(shown()).toBe('Milk+');
		await requests[1]!.answer(500);
		expect(shown()).toBe('Milk+');
		expect(kit.refresh).not.toHaveBeenCalled();
		await requests[2]!.answer(503);
		expect(errors).toEqual(['Status 500', 'Status 500', 'Status 503']);
		expect(onRefreshError).toHaveBeenCalledExactlyOnceWith(offline);
		expect(kit.refresh).toHaveBeenCalledTimes(3);
		expect(names(client.view)).toBe('Milk Bread');
		expect(client.busy).toBe(false);
	});

	test('keeps the view of an answer until a page load gives a new one, and shows a tap that waits on the new one too', async () => {
		const { client, page, check } = start(list('Milk'));
		check('milk', true);
		await nextTask();
		await requests[0]!.answer(list('Milk+', 'Jam'));
		expect(names(client.view)).toBe('Milk+ Jam');
		check('jam', true);
		page.loaded = list('Milk', 'Jam', 'Eggs');
		expect(names(client.view)).toBe('Milk Jam+ Eggs');
	});

	test('loads the list again when a list entry is gone, and is busy until then', async () => {
		const cases: [ShoppingChange, number, number][] = [
			[{ action: 'remove', ref: 'gone' }, 404, 1],
			[{ action: 'remove', ref: 'gone' }, 500, 0],
			[{ action: 'remove-loose-item', key: 'milk' }, 404, 0]
		];
		for (const [change, status, times] of cases) {
			const { client, send, errors } = start(view());
			const loaded = Promise.withResolvers<undefined>();
			kit.refresh.mockReset().mockReturnValue(loaded.promise);
			send(change);
			await nextTask();
			await requests.pop()!.answer(status);
			const label = `${change.action} ${String(status)}`;
			expect(errors, label).toEqual([`Status ${String(status)}`]);
			expect(kit.refresh, label).toHaveBeenCalledTimes(times);
			expect(client.busy, label).toBe(times > 0);
			loaded.resolve(undefined);
			await nextTask();
			expect(client.busy, label).toBe(false);
		}
	});

	test('sends the newest ref of a list entry when a change waited for an update of it, and leaves a ref on the list alone', async () => {
		const { client } = start(view({ entries: [entry('two')] }));
		const replies = ['four', 'six', 'two', 'eight'].values();
		const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
			const { value: updated } = replies.next();
			return Response.json(updated === undefined ? view() : { ...view({ entries: [entry(updated)] }), updatedRef: updated });
		});
		vi.stubGlobal('fetch', fetch);
		const sentReferences = () => fetch.mock.calls.splice(0).map(([, init]) => (JSON.parse(init.body as string) as { ref: string }).ref);
		const update = (ref: string) => client.send({ action: 'update', ref, quantity: 1 });

		await Promise.all([update('two'), update('two')]);
		expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/shopping', '/api/shopping']);
		expect(sentReferences()).toEqual(['two', 'four']);
		expect(client.view).toEqual(view({ entries: [entry('six')] }));

		// The amount goes back to the first one, so "two" is on the list again.
		await update('six');
		await update('two');
		expect(sentReferences()).toEqual(['six', 'two']);

		await client.send({ action: 'remove', ref: 'four' });
		await client.send({ action: 'remove', ref: 'gone' });
		expect(sentReferences()).toEqual(['eight', 'gone']);
	});
});
