import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import type { BasketReview, ReviewItem } from '#lib/cooklang/supermarket.ts';
import { clockTime } from '#lib/ui/history.ts';
import { layoutData } from '../../../test-layout-data';
import { recordFollowedLinks } from '../../../../test/follow';
import { reviewItem } from '../../../../test/fixtures/shopping-item';
import Page from './+page.svelte';

const kit = vi.hoisted(() => ({ refresh: vi.fn(async () => {}), refreshSync: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

let isApproved = true;
afterEach(() => {
	isApproved = true;
	localStorage.clear();
	toast.dismiss();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	vi.clearAllMocks();
});

recordFollowedLinks();
const agent = createAgent({ allow: (step) => !step.confirm || isApproved });
const visible = () => agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
const supermarket = { id: 'albert-heijn' as const, name: 'Albert Heijn' };

function reviewOf(items: ReviewItem[], changes: Partial<BasketReview> = {}): BasketReview {
	return { supermarket, items, proposalProblem: null, blockedUntil: null, takesAddress: true, ...changes };
}

function show(items: ReviewItem[], changes: Partial<BasketReview> = {}) {
	render(OverlayHost);
	const review = reviewOf(items, changes);
	return render(Page, { data: { ...layoutData(), review }, params: { supermarket: review.supermarket.id }, form: undefined });
}

function answerWith(...responses: Response[]) {
	const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
	for (const response of responses) fetch.mockResolvedValueOnce(response);
	vi.stubGlobal('fetch', fetch);
	return () => fetch.mock.calls.map(([url, init]) => [url, JSON.parse(init.body as string) as unknown]);
}

async function act(ref: string, action: string, ...values: unknown[]) {
	const result = await agent.act({ steps: [{ ref, action, args: values }] });
	expect(result.ok, result.error?.message).toBe(true);
}

const kilos = (value: number) => ({ value: { kind: 'number' as const, value }, unit: 'kg', scalable: true });
const potatoes = reviewItem('Potatoes', { quantities: [kilos(2)], sources: ['Stew'], pantry: '500 g' });
const parmesan = reviewItem('Parmesan', { optionalOnly: true, sources: ['Pasta'] });
const product = { id: '7', name: 'AH aardappelen', packSize: '1,5 kg' };
const fillButton = () => screen.getByRole('button', { name: 'Fill basket' });
const reason = () => {
	const id = CSS.escape(fillButton().getAttribute('aria-describedby') ?? '');
	return document.querySelector(`#${id}`)?.textContent;
};

test('an agent takes an item out of the fill and puts it back, and reads why it cannot fill the basket', async () => {
	show([potatoes, parmesan]);
	expect(screen.getByRole('heading', { level: 1, name: 'Fill basket at Albert Heijn' })).toBeTruthy();
	expect(screen.getByText('2 of 2 items selected')).toBeTruthy();
	expect(visible().map((entry) => [entry.component, entry.label])).toEqual([
		['checkbox', 'Potatoes'],
		['button', 'Choose product for Potatoes'],
		['menu', 'Actions for Potatoes'],
		['checkbox', 'Parmesan'],
		['button', 'Choose product for Parmesan'],
		['menu', 'Actions for Parmesan'],
		['button', 'Fill basket'],
		['text', 'Choose a product for 2 items, or deselect them.']
	]);
	expect(visible()[0]?.row).toContain('2 kg · For Stew · In pantry: 500 g');
	const box = () => screen.getByRole('checkbox', { name: 'Parmesan' }).getAttribute('aria-checked');
	expect(box()).toBe('true');
	await act('Parmesan', 'setChecked', false);
	expect(await screen.findByText('1 of 2 items selected')).toBeTruthy();
	expect(box()).toBe('false');
	expect(reason()).toBe('Choose a product for 1 item, or deselect it.');
	await act('Parmesan', 'setChecked', true);
	expect(await screen.findByText('2 of 2 items selected')).toBeTruthy();
	expect(fillButton().getAttribute('aria-disabled')).toBe('true');

	vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
	dispatchEvent(new Event('offline'));
	await waitFor(() => {
		expect(reason()).toBe('You’re offline. Reconnect to fill a basket.');
	});
	expect(fillButton().getAttribute('aria-disabled')).toBe('true');
});

test('an agent chooses products, and fills the basket after a person approves it', async () => {
	const url = '/api/supermarkets/albert-heijn';
	const matched = { ...potatoes, product };
	const changed = { ...potatoes, product: { ...product, id: '8' } };
	const answers = [matched, changed].map((item) => Response.json(reviewOf([parmesan, item])));
	const link = { url: 'https://www.ah.nl/mijnlijst/add-multiple?p=8:3', productIds: ['8'] };
	const calls = answerWith(...answers, Response.json({ links: [link] }));
	show([potatoes, parmesan]);
	const choose = async (button: string, address: string) => {
		await act(button, 'press');
		await screen.findByRole('dialog', { name: 'Match Potatoes with a product' });
		await act('Product address', 'setValue', address);
		await act('Match Potatoes with a product', 'press', 'Use this product');
	};
	await choose('Choose product for Potatoes', 'first');
	expect(await screen.findByText('AH aardappelen')).toBeTruthy();
	expect(kit.refreshSync).toHaveBeenCalledTimes(1);
	await waitFor(() => {
		// Potatoes went down, so the focus goes to the new item in its place.
		expect(focused()).toBe('Choose product for Parmesan');
	});
	await act('Parmesan', 'setChecked', false);
	await waitFor(() => {
		expect(fillButton().getAttribute('aria-disabled')).toBeNull();
	});
	expect(fillButton().getAttribute('aria-describedby')).toBeNull();
	expect(fillButton().dataset['agentConfirm']).toBe('Fills the basket at Albert Heijn');

	const packs = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Packs for Potatoes' }).value;
	await act('Packs for Potatoes', 'setValue', 5);
	expect(packs()).toBe('5');
	await choose('Change product for Potatoes', 'second');
	await waitFor(() => {
		expect(packs()).toBe('2');
		expect(focused()).toBe('Change product for Potatoes');
	});
	await act('Packs for Potatoes', 'setValue', 3);

	isApproved = false;
	const refused = await agent.act({ steps: [{ ref: 'Fill basket', action: 'press' }] });
	expect(refused.ok).toBe(false);
	expect(calls()).toHaveLength(2);
	isApproved = true;
	await act('Fill basket', 'press');
	const open = await screen.findByRole('link', { name: 'Open Albert Heijn' });
	expect(open.getAttribute('href')).toBe(link.url);
	expect(calls()).toEqual([
		[url, { action: 'match', key: 'potatoes', address: 'first' }],
		[url, { action: 'match', key: 'potatoes', address: 'second' }],
		[
			url,
			{
				action: 'fill',
				items: [
					{ key: 'parmesan', quantities: [], optionalQuantities: [], productId: null, packCount: 1 },
					{ key: 'potatoes', quantities: ['2%kg'], optionalQuantities: [], productId: '8', packCount: 3 }
				]
			}
		]
	]);
	await act('Back to the review', 'press');
	expect(await screen.findByText('1 of 2 items selected')).toBeTruthy();
	expect(packs()).toBe('3');
	expect(document.activeElement).toBe(fillButton());
});

const proposal = (id: string) => ({ id, name: `Product ${id}`, packSize: null });
const focused = () => document.activeElement?.textContent.replaceAll(/\s+/gv, ' ').trim();

test('an agent accepts proposals one after the other, and uses a search result', async () => {
	const [a, b, c] = ['A', 'B', 'C'].map((name, index) => reviewItem(name, { proposals: [proposal(String(index + 1))] })) as [
		ReviewItem,
		ReviewItem,
		ReviewItem
	];
	const done = (item: ReviewItem) => ({ ...item, product: proposal('9'), proposals: [] });
	const review = (...items: ReviewItem[]) => Response.json(reviewOf(items));
	const calls = answerWith(
		Response.json({ message: 'Gone' }, { status: 404 }),
		review(a, c, done(b)),
		review(a, done(b), done(c)),
		review(done(a), done(b), done(c)),
		Response.json({ products: [proposal('8')] }),
		review({ ...a, product: proposal('8') }, done(b), done(c))
	);
	show([a, b, c]);
	await act('Use Product 2 for B', 'press');
	expect(await screen.findByText('Couldn’t match B')).toBeTruthy();
	expect(screen.getByText('Gone')).toBeTruthy();
	for (const [button, next] of [
		['Use Product 2 for B', 'Use Product 3 for C'],
		['Use Product 3 for C', 'Use Product 1 for A'],
		['Use Product 1 for A', 'Change product for A']
	] as const) {
		await act(button, 'press');
		await waitFor(() => {
			expect(focused()).toBe(next);
		});
	}
	expect(fillButton().getAttribute('aria-disabled')).toBeNull();

	await act('Change product for A', 'press');
	await act('Search words', 'setValue', 'melk');
	await act('Find products', 'press');
	await screen.findByRole('group', { name: 'Search results' });
	await act('Match A with a product', 'press', 'Use Product 8');
	expect(await screen.findByText('Product 8')).toBeTruthy();
	const url = '/api/supermarkets/albert-heijn';
	expect(calls()).toEqual([
		[url, { action: 'accept', key: 'b', productId: '2' }],
		[url, { action: 'accept', key: 'b', productId: '2' }],
		[url, { action: 'accept', key: 'c', productId: '3' }],
		[url, { action: 'accept', key: 'a', productId: '1' }],
		[url, { action: 'search', key: 'a', words: 'melk' }],
		[url, { action: 'accept', key: 'a', productId: '8' }]
	]);
});

const picnic: Partial<BasketReview> = { supermarket: { id: 'picnic', name: 'Picnic' }, takesAddress: false };
const unknown = (name: string, extra: Partial<ReviewItem> = {}) => reviewItem(name, { proposals: null, ...extra });
const search = (key: string, words: string) => ['/api/supermarkets/picnic', { action: 'search', key, words }];
const searching = () => screen.queryAllByText('Searching Picnic…').length;

test('an agent gets proposals from a supermarket that Sous must ask, for one selected new item at a time', async () => {
	const answers: ((response: Response) => void)[] = [];
	const fetch = vi.fn((_url: string, _init: RequestInit) => {
		return new Promise<Response>((resolve) => {
			answers.push(resolve);
		});
	});
	vi.stubGlobal('fetch', fetch);
	const calls = () => fetch.mock.calls.map(([url, init]) => [url, JSON.parse(init.body as string) as unknown]);
	const matched = unknown('Matched', { product, proposals: [] });
	show([unknown('A'), unknown('B'), unknown('C'), unknown('Never', { neverHere: true }), matched], picnic);
	await waitFor(() => {
		expect(calls()).toEqual([search('a', 'A')]);
	});
	expect(searching()).toBe(3);
	await act('B', 'setChecked', false);
	expect(searching()).toBe(2);
	answers[0]?.(Response.json({ products: ['1', '2', '3', '4', '5'].map((each) => proposal(each)) }));
	await screen.findByRole('group', { name: 'Proposed products for A' });
	expect(visible().filter((entry) => entry.label?.startsWith('Use'))).toHaveLength(4);
	await waitFor(() => {
		expect(calls()).toEqual([search('a', 'A'), search('c', 'C')]);
	});
	answers[1]?.(Response.json({ products: [] }));
	await waitFor(() => {
		expect(searching()).toBe(0);
	});
	await act('B', 'setChecked', true);
	await waitFor(() => {
		expect(calls().at(-1)).toEqual(search('b', 'B'));
	});
	expect(calls()).toHaveLength(3);

	// The proposals stay after an accepted product.
	const accepted = act('Use Product 2 for A', 'press');
	await waitFor(() => {
		expect(answers).toHaveLength(4);
	});
	const chosen = reviewItem('A', { product: proposal('2') });
	const next = reviewOf([unknown('B'), unknown('C'), chosen, matched], picnic);
	answers[3]?.(Response.json(next));
	await accepted;
	await screen.findByText('Product 2');
	answers[2]?.(Response.json({ products: [proposal('6')] }));
	await screen.findByRole('group', { name: 'Proposed products for B' });
	expect(calls()).toHaveLength(4);
	expect(fillButton().getAttribute('aria-disabled')).toBe('true');
	expect(reason()).toBe('Choose a product for 2 items, or deselect them.');

	await act('Choose product for B', 'press');
	await screen.findByRole('dialog', { name: 'Match B with a product' });
	expect(screen.queryByRole('textbox', { name: 'Product address' })).toBeNull();
	expect(screen.queryByRole('button', { name: 'Use this product' })).toBeNull();
});

test('an agent gets proposals for an item that is marked as never bought here, only after it selects the item', async () => {
	const calls = answerWith(Response.json({ products: [proposal('6')] }));
	show([unknown('A', { neverHere: true })], picnic);
	await act('A', 'setChecked', true);
	await screen.findByRole('group', { name: 'Proposed products for A' });
	expect(calls()).toEqual([search('a', 'A')]);
});

test('a failed search stops the others until the user searches again', async () => {
	const calls = answerWith(
		Response.json({ message: 'No answer' }, { status: 502 }),
		Response.json({ products: [] }),
		Response.json({ products: [proposal('6')] })
	);
	show([unknown('A'), unknown('B')], picnic);
	const notice = await screen.findByRole('status', { name: 'Sous stopped the search for products' });
	expect(notice.textContent).toContain('No answer');
	expect(searching()).toBe(0);
	expect(calls()).toHaveLength(1);
	expect(kit.refresh).not.toHaveBeenCalled();
	await act('Search again', 'press');
	await screen.findByRole('group', { name: 'Proposed products for B' });
	expect(focused()).toBe('Choose product for A');
	expect(calls()).toEqual([search('a', 'A'), search('a', 'A'), search('b', 'B')]);
	expect(screen.queryByRole('status', { name: 'Sous stopped the search for products' })).toBeNull();
});

test('a search again without an item that needs one sends nothing', async () => {
	const calls = answerWith(Response.json({ message: 'No answer' }, { status: 502 }));
	show([unknown('A')], picnic);
	await screen.findByRole('button', { name: 'Search again' });
	await act('A', 'setChecked', false);
	await act('Search again', 'press');
	await waitFor(() => {
		expect(screen.queryByRole('button', { name: 'Search again' })).toBeNull();
	});
	expect(calls()).toHaveLength(1);
});

test('after a block, the review searches no more, says until when, and keeps the known matches', async () => {
	const items = [unknown('A'), unknown('B'), { ...potatoes, product }];
	const blockedUntil = '2026-12-25T15:00:00.000Z';
	const calls = answerWith(Response.json({ message: 'Blocked' }, { status: 503 }));
	const { rerender } = show(items, picnic);
	kit.refresh.mockImplementationOnce(() => rerender({ data: { ...layoutData(), review: reviewOf(items, { ...picnic, blockedUntil }) } }));
	const notice = await screen.findByRole('status', { name: 'Sous cannot propose products now' });
	expect(notice.textContent).toContain(`Sous sends nothing to Picnic until ${clockTime(blockedUntil)}.`);
	expect(notice.textContent).not.toContain('paste');
	expect(screen.queryByRole('button', { name: 'Search again' })).toBeNull();
	expect(screen.getByText('AH aardappelen')).toBeTruthy();
	expect(searching()).toBe(0);
	expect(calls()).toHaveLength(1);
});

test('the review says why Sous cannot propose products', () => {
	show([potatoes], { proposalProblem: 'Sous could not get the products' });
	const notice = screen.getByRole('status', { name: 'Sous cannot propose products now' });
	expect(notice.textContent).toContain('Sous could not get the products');
	expect(notice.textContent).toContain('You can paste the address of each product instead.');
});

test('an agent marks an item as never bought here, selects it for one fill, and removes the mark', async () => {
	const url = '/api/supermarkets/albert-heijn';
	const marked = { ...parmesan, neverHere: true };
	const matched = { ...potatoes, product };
	const calls = answerWith(
		Response.json({ message: 'Broken' }, { status: 500 }),
		Response.json(reviewOf([matched, marked])),
		Response.json(reviewOf([parmesan, matched]))
	);
	show([parmesan, matched]);
	const setMark = (item: string) => act('Actions for Parmesan', 'press', item);
	await setMark('Never at Albert Heijn');
	expect(await screen.findByText('Couldn’t change Parmesan')).toBeTruthy();
	expect(screen.getByText('2 of 2 items selected')).toBeTruthy();

	await setMark('Never at Albert Heijn');
	expect(await screen.findByText('1 of 2 items selected')).toBeTruthy();
	expect(visible().map((entry) => entry.label)).not.toContain('Choose product for Parmesan');
	expect(visible().find((entry) => entry.label === 'Parmesan')?.row).toContain('Never at Albert Heijn · Optional');
	// The row moved, so the page puts the focus back.
	await waitFor(() => {
		expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Actions for Parmesan' }));
	});
	expect(fillButton().getAttribute('aria-disabled')).toBeNull();

	await act('Parmesan', 'setChecked', true);
	expect(await screen.findByText('2 of 2 items selected')).toBeTruthy();
	expect(reason()).toBe('Choose a product for 1 item, or deselect it.');
	expect(visible().map((entry) => entry.label)).toContain('Choose product for Parmesan');
	await act('Parmesan', 'setChecked', false);

	await setMark('Remove “Never at Albert Heijn”');
	expect(await screen.findByText('2 of 2 items selected')).toBeTruthy();
	expect(screen.queryByText(/Never at Albert Heijn/v)).toBeNull();
	expect(kit.refreshSync).toHaveBeenCalledTimes(2);
	expect(calls()).toEqual([
		[url, { action: 'set-never-here', key: 'parmesan', neverHere: true }],
		[url, { action: 'set-never-here', key: 'parmesan', neverHere: true }],
		[url, { action: 'set-never-here', key: 'parmesan', neverHere: false }]
	]);
});

test('after the mark "never here" on a new item, the focus goes to the next new item', async () => {
	const [a, b, c] = [reviewItem('A'), reviewItem('B'), reviewItem('C')];
	const [markedA, markedB, markedC] = [a, b, c].map((item) => ({ ...item, neverHere: true })) as [ReviewItem, ReviewItem, ReviewItem];
	const reviews = [
		[a, c, markedB],
		[c, markedA, markedB],
		[markedA, markedB, markedC]
	];
	answerWith(...reviews.map((items) => Response.json(reviewOf(items))));
	show([a, b, c]);
	for (const [name, next] of [
		['B', 'Choose product for C'],
		['A', 'Choose product for C']
	] as const) {
		await act(`Actions for ${name}`, 'press', 'Never at Albert Heijn');
		await waitFor(() => {
			expect(focused()).toBe(next);
		});
	}
	// The user selected A for this fill, so A needs a product too.
	await act('A', 'setChecked', true);
	await act('Actions for C', 'press', 'Never at Albert Heijn');
	await waitFor(() => {
		expect(focused()).toBe('Choose product for A');
	});
});

test('the review loads the list again after a change, but not after a different failure', async () => {
	const message = 'The shopping list changed after this review. Check the items again.';
	answerWith(Response.json({ message: 'Broken' }, { status: 500 }), Response.json({ message }, { status: 409 }));
	show([{ ...potatoes, product }]);
	await act('Fill basket', 'press');
	expect(await screen.findByText('Broken')).toBeTruthy();
	expect(kit.refresh).not.toHaveBeenCalled();
	await act('Fill basket', 'press');
	expect(await screen.findByText(message)).toBeTruthy();
	expect(kit.refresh).toHaveBeenCalledTimes(1);
});

test('an agent finds the way back when nothing is left to buy', () => {
	show([]);
	expect(screen.getByRole('heading', { name: 'Nothing is left to buy' })).toBeTruthy();
	expect(visible().map((entry) => entry.label)).toEqual(['Open the shopping list']);
	expect(screen.getByRole('link', { name: 'Open the shopping list' }).getAttribute('href')).toBe('/shopping');
});

test('an agent changes the one pack count of two items with the same product, and the fill sends it for both', async () => {
	const url = 'https://www.ah.nl/mijnlijst/add-multiple?p=7:4';
	const calls = answerWith(Response.json({ links: [{ url, productIds: ['7'] }] }));
	show([
		{ ...potatoes, product },
		{ ...parmesan, product: { ...product, packSize: null } }
	]);
	const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: /^Packs for/v });
	expect(field().getAttribute('aria-label')).toBe('Packs for Potatoes');
	expect(visible().find((entry) => entry.label === 'Potatoes')?.row).toContain('Check the pack count Also for Parmesan');
	expect(screen.getByText('Included in the packs for Potatoes')).toBeTruthy();

	// Each of the two rows names the other item, so an agent needs the ref of the checkbox.
	const checkbox = visible().find((entry) => entry.label === 'Potatoes')?.ref ?? '';
	await act('Packs for Potatoes', 'setValue', 4);
	await waitFor(() => {
		expect(screen.queryByText('Check the pack count')).toBeNull();
	});
	await act(checkbox, 'setChecked', false);
	await waitFor(() => {
		expect(field().getAttribute('aria-label')).toBe('Packs for Parmesan');
	});
	expect(field().value).toBe('1');
	await act(checkbox, 'setChecked', true);
	await waitFor(() => {
		expect(field().value).toBe('4');
	});
	await act('Fill basket', 'press');
	await screen.findByRole('link', { name: 'Open Albert Heijn' });
	expect(calls()).toMatchObject([[expect.anything(), { items: [{ packCount: 4 }, { packCount: 4 }] }]]);
});

const stored = () => localStorage.getItem('sous:open-fill:albert-heijn');
const question = 'Are the products in your basket at Albert Heijn?';
const parts = [
	{ url: 'https://www.ah.nl/1', productIds: ['7'] },
	{ url: 'https://www.ah.nl/2', productIds: ['9'] }
];

test('the review keeps the open parts after a reload, asks about the basket after the last one, and marks the items', async () => {
	const empty = Response.json(reviewOf([]));
	const failed = Response.json({ message: 'Try later' }, { status: 503 });
	const calls = answerWith(Response.json({ links: parts }), failed, empty);
	show([{ ...potatoes, product }, parmesan]);
	await act('Parmesan', 'setChecked', false);
	await act('Fill basket', 'press');
	await screen.findByRole('link', { name: 'Open part 1 of 2' });
	expect(stored()).toBeNull();
	await act('Open part 1 of 2', 'press');
	cleanup();

	show([{ ...potatoes, product }, parmesan]);
	expect(await screen.findByText(/^Next: part 2 of 2/v)).toBeTruthy();
	expect(screen.queryByText(question)).toBeNull();
	await act('Open part 2 of 2', 'press');
	expect(await screen.findByText(question)).toBeTruthy();
	cleanup();

	// Each item is checked off in the meantime, but the question stays.
	show([]);
	expect(await screen.findByText(question)).toBeTruthy();
	await act('Yes, mark as in basket', 'press');
	expect(await screen.findByText('Try later')).toBeTruthy();
	expect(stored()).not.toBeNull();
	await act('Yes, mark as in basket', 'press');
	expect(await screen.findByRole('heading', { name: 'Nothing is left to buy' })).toBeTruthy();
	expect(calls().at(-1)).toEqual([
		'/api/supermarkets/albert-heijn',
		{ action: 'confirm', items: [{ key: 'potatoes', quantities: ['2%kg'], optionalQuantities: [] }] }
	]);
	expect(kit.refresh).toHaveBeenCalledTimes(1);
	expect(stored()).toBeNull();
	expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Open the shopping list' }));
});

test('the question about a part marks only its items, "No" ends the fill, and the review says when the browser cannot keep it', async () => {
	const answered = Response.json(reviewOf([]));
	const calls = answerWith(Response.json({ links: parts }), answered, Response.json({ links: parts.slice(1) }));
	show([
		{ ...potatoes, product },
		{ ...parmesan, product: { ...product, id: '9' } }
	]);
	await act('Fill basket', 'press');
	await screen.findByRole('link', { name: 'Open part 1 of 2' });
	await act('Open part 1 of 2', 'press');
	await act('Back to the review', 'press');
	const asked = await screen.findByRole('group', { name: 'Are the products of part 1 in your basket at Albert Heijn?' });
	expect(asked.parentElement).toBe(document.activeElement);
	expect(screen.queryByRole('button', { name: 'Back to the review' })).toBeNull();
	expect(stored()).not.toBeNull();
	await act('Yes, mark as in basket', 'press');
	expect(await screen.findByText('2 of 2 items selected')).toBeTruthy();
	expect(calls().at(-1)).toEqual([
		'/api/supermarkets/albert-heijn',
		{ action: 'confirm', items: [{ key: 'potatoes', quantities: ['2%kg'], optionalQuantities: [] }] }
	]);
	expect(stored()).toBeNull();

	vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
		throw new Error('Blocked');
	});
	await act('Fill basket', 'press');
	await screen.findByRole('link', { name: 'Open Albert Heijn' });
	await act('Open Albert Heijn', 'press');
	expect(await screen.findByText('This browser won’t keep this fill. Come back to this page before you close it.')).toBeTruthy();
	await act('No, keep on the list', 'press');
	await waitFor(() => {
		expect(document.activeElement).toBe(fillButton());
	});
	expect(calls()).toHaveLength(3);
});

test('the review tells the user to check the basket when it cannot read the stored fill, until the next fill', async () => {
	answerWith(Response.json({ message: 'Broken' }, { status: 500 }));
	localStorage.setItem('sous:open-fill:albert-heijn', '{');
	show([{ ...potatoes, product }]);
	const message = await screen.findByRole('alert', { name: 'Sous lost the last fill at Albert Heijn' });
	expect(document.activeElement?.contains(message)).toBe(true);
	expect(document.activeElement).not.toBe(document.body);
	expect(visible().map((entry) => entry.label)).toContainEqual(expect.stringMatching(/^This browser has a fill that Sous cannot read\./v));
	expect(stored()).toBeNull();
	await act('Fill basket', 'press');
	await waitFor(() => {
		expect(screen.queryByRole('alert', { name: 'Sous lost the last fill at Albert Heijn' })).toBeNull();
	});
});

const picnicMilk = reviewItem('Milk', { product: { id: 's1', name: 'Melk', packSize: '1 l' } });
const picnicRice = reviewItem('Rice', { product: { id: 's2', name: 'Rijst', packSize: '1 kg' } });

test('an agent fills the basket at Picnic after a person approves it, and the page then shows what is left to buy', async () => {
	const answer = Promise.withResolvers<Response>();
	const fetch = vi.fn((_url: string, _init: RequestInit) => answer.promise);
	vi.stubGlobal('fetch', fetch);
	const { rerender } = show([picnicMilk, picnicRice], picnic);
	kit.refresh.mockImplementationOnce(() => rerender({ data: { ...layoutData(), review: reviewOf([], picnic) } }));
	isApproved = false;
	const refused = await agent.act({ steps: [{ ref: 'Fill basket', action: 'press' }] });
	expect(refused.ok).toBe(false);
	expect(fetch).not.toHaveBeenCalled();
	isApproved = true;
	const filled = act('Fill basket', 'press');
	await waitFor(() => {
		expect(reason()).toBe('The fill is in progress. It can take a minute.');
	});
	expect(fillButton().getAttribute('aria-disabled')).toBe('true');
	answer.resolve(Response.json({ addedCount: 2, problems: [], notSentCount: 0 }));
	await filled;
	expect(await screen.findByText('Sous put 2 products in the basket at Picnic')).toBeTruthy();
	expect(screen.getByRole('heading', { name: 'Nothing is left to buy' })).toBeTruthy();
	expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Open the shopping list' }));
	expect(fetch).toHaveBeenCalledTimes(1);
	expect(JSON.parse(fetch.mock.calls[0]?.[1].body as string)).toMatchObject({
		action: 'fill',
		items: [
			{ key: 'milk', productId: 's1' },
			{ key: 'rice', productId: 's2' }
		]
	});
});

test('an agent reads which products Picnic refused, and the message stays until the next fill', async () => {
	const result = { addedCount: 1, problems: [{ productId: 's1', reason: 'Picnic refused this product.' }], notSentCount: 0 };
	answerWith(Response.json(result), Response.json({ addedCount: 1, problems: [], notSentCount: 0 }));
	const { rerender } = show([picnicMilk, picnicRice], picnic);
	kit.refresh.mockImplementationOnce(() => rerender({ data: { ...layoutData(), review: reviewOf([picnicMilk], picnic) } }));
	await act('Fill basket', 'press');
	const notice = await screen.findByRole('alert', { name: 'Not every product is in the basket at Picnic' });
	expect(notice.parentElement).toBe(document.activeElement);
	expect(visible().filter((entry) => entry.component === 'text')).toMatchObject([
		{ label: 'Melk (for Milk): Picnic refused this product.' },
		{ label: 'Sous put 1 product in the basket.' }
	]);
	expect(screen.getByText('1 of 1 items selected')).toBeTruthy();
	fillButton().focus();
	await act('Fill basket', 'press');
	expect(await screen.findByText('Sous put 1 product in the basket at Picnic')).toBeTruthy();
	expect(screen.queryByRole('alert', { name: 'Not every product is in the basket at Picnic' })).toBeNull();
	expect(document.activeElement).toBe(fillButton());
});

test('after a lost answer of Sous, the page says to check the basket at Picnic, and it keeps the review', async () => {
	const fetch = vi.fn(() => Promise.reject(new TypeError('Failed')));
	vi.stubGlobal('fetch', fetch);
	show([picnicMilk], picnic);
	await act('Fill basket', 'press');
	const lost = 'Sous gave no result for this fill';
	const warning = 'Some products can be in the basket at Picnic. Check the basket before you fill it again.';
	const offline = await screen.findByRole('alert', { name: lost });
	expect(offline.textContent).toContain(warning);
	answerWith(
		new Response('{"added', { status: 200 }),
		Response.json({ message: 'Gateway timeout' }, { status: 504 }),
		Response.json({ message: 'Changed' }, { status: 409 })
	);
	await act('Fill basket', 'press');
	const cutOff = await screen.findByRole('alert', { name: lost });
	expect(cutOff.textContent).toContain(warning);
	expect(cutOff.textContent).toContain('JSON');
	await act('Fill basket', 'press');
	const timeout = await screen.findByRole('alert', { name: lost });
	expect(timeout.textContent).toContain('Gateway timeout');
	expect(kit.refresh).not.toHaveBeenCalled();
	await act('Fill basket', 'press');
	expect(await screen.findByText('Changed')).toBeTruthy();
	expect(screen.queryByRole('alert', { name: lost })).toBeNull();
	expect(kit.refresh).toHaveBeenCalledTimes(1);
});
