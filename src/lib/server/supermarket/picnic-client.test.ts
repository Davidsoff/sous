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
