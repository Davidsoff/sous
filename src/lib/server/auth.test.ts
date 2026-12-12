import { describe, expect, it } from 'vitest';
import { authenticate, authorOf, isTrusted, proxyList, trustWarning } from './auth';
import { loadConfig } from './config';

const forward = loadConfig({}).auth;

function headers(values: Record<string, string>): Headers {
	return new Headers(values);
}

describe('proxyList', () => {
	it('matches addresses and ranges', () => {
		const list = proxyList(['10.0.0.0/8', '192.168.1.5', 'fd00::/8', '::1']);
		expect(isTrusted(list, '10.1.2.3')).toBe(true);
		expect(isTrusted(list, '::ffff:10.1.2.3')).toBe(true);
		expect(isTrusted(list, '::FFFF:192.168.1.5')).toBe(true);
		expect(isTrusted(list, '192.168.1.6')).toBe(false);
		expect(isTrusted(list, '11.0.0.1')).toBe(false);
		expect(isTrusted(list, 'fd12::1')).toBe(true);
		expect(isTrusted(list, '::1')).toBe(true);
		expect(isTrusted(list, 'fe80::1')).toBe(false);
		expect(isTrusted(list, 'not-an-ip')).toBe(false);
		expect(isTrusted(list, '')).toBe(false);
		expect(isTrusted(list, 'x::ffff:10.1.2.3')).toBe(false);
		expect(isTrusted(list, '::ffff:10.1.2.3x')).toBe(false);
		expect(isTrusted(list, '::ffff:192.168.1.6')).toBe(false);
		expect(isTrusted(list, '::ffff:0a01:0203')).toBe(true);
	});
	it('rejects things that are not addresses', () => {
		expect(() => proxyList(['ingress.local'])).toThrow('Not an IP address or range: ingress.local');
	});
});

describe('authenticate', () => {
	it('uses the development user when auth is off', () => {
		const config = loadConfig({ AUTH_MODE: 'none', DEV_USER: 'sam' }).auth;
		expect(authenticate(headers({}), '1.2.3.4', config)).toEqual({
			ok: true,
			user: { id: 'sam', name: 'sam', email: 'sam@localhost', groups: [] }
		});
	});

	it('reads the Authelia headers', () => {
		const result = authenticate(
			headers({ 'Remote-User': ' alice ', 'Remote-Name': 'Alice A', 'Remote-Email': 'a@x', 'Remote-Groups': 'family, admins,' }),
			'10.0.0.1',
			forward
		);
		expect(result).toEqual({ ok: true, user: { id: 'alice', name: 'Alice A', email: 'a@x', groups: ['family', 'admins'] } });
	});

	it('trims whitespace that the Headers class keeps', () => {
		const result = authenticate(
			headers({ 'Remote-User': '\u{A0}dana\u{A0}', 'Remote-Name': '\u{A0}Dana D\u{A0}', 'Remote-Email': '\u{A0}d@x\u{A0}' }),
			'',
			forward
		);
		expect(result).toEqual({ ok: true, user: { id: 'dana', name: 'Dana D', email: 'd@x', groups: [] } });
		expect(authenticate(headers({ 'Remote-User': 'dana', 'Remote-Name': '\u{A0}', 'Remote-Email': '\u{A0}' }), '', forward)).toEqual({
			ok: true,
			user: { id: 'dana', name: 'dana', email: 'dana@users.noreply', groups: [] }
		});
	});

	it('fills in missing names and emails', () => {
		const result = authenticate(headers({ 'Remote-User': 'bob', 'Remote-Name': ' ', 'Remote-Email': '' }), '', forward);
		expect(result).toEqual({ ok: true, user: { id: 'bob', name: 'bob', email: 'bob@users.noreply', groups: [] } });
	});

	it('requires the user header', () => {
		expect(authenticate(headers({}), '', forward)).toMatchObject({
			ok: false,
			status: 401,
			message: expect.stringContaining('Authelia') as string
		});
		expect(authenticate(headers({ 'Remote-User': '  ' }), '', forward)).toMatchObject({ ok: false, status: 401 });
		expect(authenticate(headers({ 'Remote-User': '\u{A0}' }), '', forward)).toMatchObject({ ok: false, status: 401 });
	});

	it('checks groups', () => {
		const config = loadConfig({ AUTH_ALLOWED_GROUPS: 'family,cooks' }).auth;
		expect(authenticate(headers({ 'Remote-User': 'a', 'Remote-Groups': 'guests' }), '', config)).toEqual({
			ok: false,
			status: 403,
			message: 'Your account is not in a group allowed to use this app.'
		});
		expect(authenticate(headers({ 'Remote-User': 'a' }), '', config)).toMatchObject({ ok: false, status: 403 });
		expect(authenticate(headers({ 'Remote-User': 'a', 'Remote-Groups': 'guests,cooks' }), '', config)).toMatchObject({ ok: true });
	});

	it('only trusts headers from the proxy', () => {
		const config = loadConfig({ AUTH_TRUSTED_PROXIES: '10.0.0.0/8' }).auth;
		const h = headers({ 'Remote-User': 'a' });
		expect(authenticate(h, '172.16.0.1', config)).toEqual({
			ok: false,
			status: 403,
			message: 'This request did not come through the sign-in proxy.'
		});
		expect(authenticate(h, '10.0.0.9', config)).toMatchObject({ ok: true });
		expect(authenticate(h, '10.0.0.9', config, proxyList(['192.168.0.0/16']))).toMatchObject({ ok: false, status: 403 });
	});

	it('uses custom header names', () => {
		const config = loadConfig({ AUTH_USER_HEADER: 'X-Forwarded-User' }).auth;
		expect(authenticate(headers({ 'x-forwarded-user': 'carol' }), '', config)).toMatchObject({ ok: true, user: { id: 'carol' } });
	});
});

describe('authorOf', () => {
	it('turns a user into a git author', () => {
		expect(authorOf({ id: 'a', name: 'Alice', email: 'a@x', groups: [] })).toEqual({ name: 'Alice', email: 'a@x' });
	});
});

describe('trustWarning', () => {
	it('warns when forward auth trusts every address', () => {
		expect(trustWarning(forward)).toBe(
			"AUTH_TRUSTED_PROXIES is not set, so sign-in headers are trusted from any address. Set it to the forward-auth proxy's addresses unless only that proxy can reach the app."
		);
	});
	it('stays quiet with trusted proxies or without auth', () => {
		expect(trustWarning(loadConfig({ AUTH_TRUSTED_PROXIES: '10.0.0.0/8' }).auth)).toBeNull();
		expect(trustWarning(loadConfig({ AUTH_MODE: 'none' }).auth)).toBeNull();
	});
});
