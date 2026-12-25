import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { failure } from '../test-helpers';
import { openPicnic, PicnicError } from './picnic-client';

// Takes the place of the network. The package reads the global fetch at each request, so no request leaves the test.
const network = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
	network.mockReset();
	vi.stubGlobal('fetch', network);
});
afterEach(() => {
	vi.unstubAllGlobals();
});

function answer(body: object | null, key?: string): void {
	const init = key === undefined ? {} : { headers: { 'x-picnic-auth': key } };
	network.mockResolvedValueOnce(new Response(body === null ? null : JSON.stringify(body), init));
}

function setup(sessionKey: string | null = null) {
	const keys: string[] = [];
	const onSessionKey = async (key: string) => {
		keys.push(key);
	};
	const client = openPicnic({ deviceId: '0123456789ABCDEF', sessionKey, onSessionKey });
	return { client, keys };
}

function sent() {
	return network.mock.calls.map(([url, init]) => {
		const headers = new Headers(init.headers);
		const { pathname } = new URL(url);
		return [pathname, headers.get('x-picnic-auth'), headers.get('x-picnic-did')];
	});
}

const LOGIN = { user_id: 'u', second_factor_authentication_required: true, show_second_factor_authentication_intro: false };
const DEVICE = '0123456789ABCDEF';

it('signs in and out, and gives and uses the new session key of each answer that has one', async () => {
	const { client, keys } = setup();
	answer(LOGIN, 'KEY-1');
	expect(await client.signIn('cook@example.com', 'secret')).toEqual({ needsCode: true });
	answer(null, 'KEY-2');
	await client.sendCode();
	answer(null, 'KEY-3');
	await client.confirmCode('123456');
	answer(null, 'KEY-3');
	await client.signOut();
	expect(keys).toEqual(['KEY-1', 'KEY-2', 'KEY-3']);
	expect(sent()).toEqual([
		['/api/15/user/login', null, null],
		['/api/15/user/2fa/generate', 'KEY-1', DEVICE],
		['/api/15/user/2fa/verify', 'KEY-2', DEVICE],
		['/api/15/user/logout', 'KEY-3', null]
	]);
	expect(network.mock.calls.map(([, init]) => init.body)).toContain('{"channel":"SMS"}');
	expect(network.mock.calls.every(([url]) => url.startsWith('https://storefront-prod.nl.picnicinternational.com/'))).toBe(true);
});

it('uses a saved session key, and gives no key if the answer has none', async () => {
	const { client, keys } = setup('KEY-saved');
	answer(null);
	await client.signOut();
	expect(sent()).toEqual([['/api/15/user/logout', 'KEY-saved', null]]);
	expect(keys).toEqual([]);
});

it('gives each failure a text of Sous, without the text of Picnic and without the original error', async () => {
	const secret = 'pass-WORD-1';
	const picnicSays = (code: string, status: number) => Response.json({ error: { code, message: secret } }, { status });
	const noAnswer = 'Sous got no usable answer from Picnic. Try again later.';
	const cases = [
		[picnicSays('AUTH_INVALID_CRED', 401), 'wrong-password', 400, 'email address and password'],
		[picnicSays('OTP_NOT_VALID', 400), 'wrong-code', 400, 'does not accept this code'],
		[new Response(`<html>${secret}</html>`, { status: 403 }), 'blocked', 503, 'Picnic blocks Sous at the moment. Try again in one hour.'],
		[picnicSays('OTHER', 500), 'refused', 502, 'Picnic refused the request. Try again later.'],
		[new Response(`not JSON: ${secret}`), 'no-answer', 502, noAnswer],
		[new TypeError(secret), 'no-answer', 502, noAnswer]
	] as const;
	for (const [result, reason, status, message] of cases) {
		network.mockImplementationOnce(() => (result instanceof Error ? Promise.reject(result) : Promise.resolve(result)));
		const error = await failure(setup().client.signIn('cook@example.com', secret));
		expect(error).toBeInstanceOf(PicnicError);
		expect(error).toMatchObject({ name: 'PicnicError', reason, status, message: expect.stringContaining(message) as string });
		expect((error as Error).cause).toBeUndefined();
		expect((error as Error).stack).not.toContain(secret);
	}
});

const rsc = (...rows: string[]) =>
	new Response(rows.join('\n'), { headers: { 'content-type': 'text/x-component', 'x-page-version': '7' } });
const SEARCH_PAGE = [
	'1:I["./search-page-params/search-page-params-provider.tsx",["params.1"],"Provider"]',
	'2:I["./search-page-content/results/index.tsx",["results.1"],"Results"]',
	'0:["$","$L1",null,{"params":{"dayOffset":0,"searchId":"id"}}]'
];

// Answers the requests of one search as Picnic does: a page, the address of its scripts, the script, and the results.
function answerSearch(storeResults: object): void {
	network.mockImplementation(async (url) => {
		if (url.includes('/pages/search-page-results')) return rsc(...SEARCH_PAGE);
		if (url.endsWith('/bootstrap')) return Response.json({ in_app_feature_config: { client_component_cdn_base_url: 'https://cdn.test' } });
		if (url.startsWith('https://cdn.test/')) return new Response('act_fetchSearchResults_ab12');
		return rsc(`0:${JSON.stringify(['$', 'results', null, { storeResults }])}`);
	});
}

function tile(id: string, title: string, extra: object = {}) {
	return { type: 'sellable', id, title: { title }, ...extra };
}

it('searches with the words only, and gives each product that Picnic can deliver one time', async () => {
	const { client } = setup('KEY-1');
	const milk = tile('s1', 'Halfvolle melk', {
		subtitle: { text: 'Campina' },
		price: { priceValue: 1.29 },
		suffixes: [{ type: 'TEXT', text: '1.5 liter' }]
	});
	const organic = tile('s2', 'Melk', {
		title: { title: 'Melk', prefix: 'Bio ' },
		suffixes: [
			{ type: 'TEXT', text: '500 gram' },
			{ type: 'TEXT', text: 'In prijs verlaagd' }
		]
	});
	const sections = [
		{ items: [milk] },
		{ items: [organic, milk, tile('s3', 'Weg', { unavailability: {} }), tile('s4', 'Picnic melk', { subtitle: { text: 'Picnic' } })] }
	];
	answerSearch({ SUPERMARKET: { sections } });
	expect(await client.search('halfvolle melk')).toEqual([
		{ id: 's1', name: 'Campina Halfvolle melk', packSize: '1.5 liter', price: 1.29 },
		{ id: 's2', name: 'Bio Melk', packSize: '500 gram' },
		{ id: 's4', name: 'Picnic melk', packSize: null }
	]);
	const [page, ...others] = network.mock.calls.map(([url]) => new URL(url)) as [URL, ...URL[]];
	expect(page.search).toBe('?search_term=halfvolle%20melk');
	expect(others.map((url) => url.search)).toEqual(['', '', '']);

	answerSearch({});
	expect(await client.search('niets')).toEqual([]);
});

it('says that Picnic refuses the session key for each error 401 of a search, and leaves out the text of Picnic', async () => {
	const secret = 'KEY-secret';
	const cases = [
		[Response.json({ error: { code: 'AUTH_INVALID_CRED', message: secret } }, { status: 401 }), 'session-refused', 409],
		[new Response(secret, { status: 401 }), 'session-refused', 409],
		[Response.json({ error: { code: 'OTHER', message: secret } }, { status: 400 }), 'refused', 502],
		[new Response(`<html>${secret}</html>`, { status: 403 }), 'blocked', 503],
		[rsc(secret), 'no-answer', 502]
	] as const;
	for (const [response, reason, status] of cases) {
		network.mockResolvedValueOnce(response);
		const error = await failure(setup(secret).client.search('melk'));
		expect(error).toMatchObject({ reason, status });
		expect((error as Error).stack).not.toContain(secret);
	}
});

const cartWith = (...productIds: string[]) =>
	Response.json({ items: productIds.map((id) => ({ type: 'ORDER_LINE', id: `line-${id}`, items: [{ type: 'ORDER_ARTICLE', id }] })) });

it('adds the packs of a product with one request that has only the product id and the count', async () => {
	const { client } = setup('KEY-1');
	network.mockResolvedValueOnce(cartWith('s9', 's1'));
	await client.addToBasket('s1', 3);
	expect(sent()).toEqual([['/api/15/cart/add_product', 'KEY-1', DEVICE]]);
	expect(network.mock.calls.at(0)?.[1]).toMatchObject({ method: 'POST', body: '{"product_id":"s1","count":3}' });
});

it('says for each failed add if Picnic refused the product or if the result is unknown, and sends no request again', async () => {
	const secret = 'KEY-secret';
	const picnicSays = (status: number) => Response.json({ error: { code: 'OTHER', message: secret } }, { status });
	const cases = [
		[picnicSays(400), 'product-refused'],
		[picnicSays(499), 'product-refused'],
		[picnicSays(401), 'session-refused'],
		[picnicSays(429), 'blocked'],
		[new Response(`<html>${secret}</html>`, { status: 403 }), 'blocked'],
		[cartWith('s9'), 'not-in-basket'],
		[picnicSays(500), 'add-unknown'],
		[new Response(secret), 'add-unknown'],
		[new DOMException(secret, 'TimeoutError'), 'add-unknown']
	] as const;
	for (const [result, reason] of cases) {
		network.mockImplementationOnce(() => (result instanceof Response ? Promise.resolve(result) : Promise.reject(result)));
		const error = await failure(setup(secret).client.addToBasket('s1', 1));
		expect(error).toMatchObject({ name: 'PicnicError', reason });
		expect((error as Error).stack).not.toContain(secret);
	}
	expect(network).toHaveBeenCalledTimes(cases.length);
});
