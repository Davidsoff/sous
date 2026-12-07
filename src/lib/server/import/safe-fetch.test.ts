import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createGzip, gzipSync, brotliCompressSync, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ImportError } from './errors';
import { checkUrl, guardedLookup, isPublicAddress, safeFetch } from './safe-fetch';

describe('isPublicAddress', () => {
	it.each([
		['8.8.8.8', true],
		['1.1.1.1', true],
		['2606:4700:4700::1111', true],
		['::ffff:8.8.8.8', true],
		['10.1.2.3', false],
		['127.0.0.1', false],
		['172.16.0.1', false],
		['172.31.255.255', false],
		['172.32.0.1', true],
		['192.168.1.1', false],
		['169.254.169.254', false],
		['100.64.0.1', false],
		['0.0.0.0', false],
		['224.0.0.1', false],
		['255.255.255.255', false],
		['198.18.0.1', false],
		['::1', false],
		['::', false],
		['[::1]', false],
		['[2606:4700:4700::1111]', true],
		['8.8[.8.8', false],
		['8.8].8.8', false],
		['fd00::1', false],
		['fe80::1', false],
		['ff02::1', false],
		['64:ff9b::a00:1', false],
		['::ffff:127.0.0.1', false],
		['::FFFF:10.0.0.1', false],
		['::ffff:7f00:1', false],
		['[::ffff:192.168.0.1]', false],
		['2001:db8::1', false],
		['example.com', false]
	])('%s → %s', (address, expected) => {
		expect(isPublicAddress(address)).toBe(expected);
	});
});

describe('checkUrl', () => {
	it('accepts public web addresses and drops credentials', () => {
		expect(checkUrl(' https://user:pw@example.com/a#b ', false).href).toBe('https://example.com/a');
		expect(checkUrl('http://127.0.0.1/', true).href).toBe('http://127.0.0.1/');
	});
	it('refuses everything else', () => {
		expect(() => checkUrl('nonsense', false)).toThrow('That is not a web address');
		expect(() => checkUrl('file:///etc/passwd', false)).toThrow('Only http and https');
		expect(() => checkUrl('ftp://example.com', false)).toThrow('Only http and https');
		expect(() => checkUrl('http://127.0.0.1/', false)).toThrow('private network');
		expect(() => checkUrl('http://[::1]/', false)).toThrow('private network');
		expect(() => checkUrl('http://169.254.169.254/latest', false)).toThrow(ImportError);
	});
});

function lookup(isPrivateAllowed: boolean, hostname: string, isAll: boolean): Promise<unknown[]> {
	return new Promise<unknown[]>((resolve) => {
		guardedLookup(isPrivateAllowed)(hostname, { all: isAll }, (...arguments_) => {
			resolve(arguments_);
		});
	});
}

async function failure(promise: Promise<unknown>): Promise<Error> {
	try {
		await promise;
	} catch (error) {
		if (error instanceof Error) return error;
	}
	throw new Error('The promise did not fail with an Error');
}

describe('guardedLookup', () => {
	it('refuses names that point at private addresses', async () => {
		const [error, address] = await lookup(false, 'localhost', true);
		expect(error).toBeInstanceOf(ImportError);
		expect(error).toMatchObject({ status: 403, message: "localhost is on a private network, so it can't be imported from" });
		expect(address).toBeUndefined();
	});

	it('answers in the form that the caller asked for', async () => {
		const [error, addresses] = await lookup(true, 'localhost', true);
		expect(error).toBeNull();
		const list = addresses as { address: unknown; family: unknown }[];
		expect(list.length).toBeGreaterThan(0);
		expect(typeof list.at(0)?.address).toBe('string');
		expect(typeof list.at(0)?.family).toBe('number');
		const [, address, family] = await lookup(true, 'localhost', false);
		expect(address).toBe(list.at(0)?.address);
		expect([4, 6]).toContain(family);
	});

	it('passes DNS errors on', async () => {
		const [error, address] = await lookup(true, 'name.invalid', true);
		expect(error).toMatchObject({ code: 'ENOTFOUND' });
		expect(address).toBeUndefined();
	});
});

describe('safeFetch', () => {
	let server: Server;
	let base: string;
	const closed = new Map<string, Promise<void>>();
	const big = Buffer.alloc(32 * 1024 * 1024, 'x');
	// Resolves when the server is done with the response: it sent everything, or the client hung up.
	const serverDone = (path: string) => {
		return Promise.race([
			closed.get(path),
			new Promise((_, reject) => {
				return setTimeout(() => {
					reject(new Error(`${path} is still open`));
				}, 2000);
			})
		]);
	};
	beforeAll(async () => {
		server = createServer((request, response) => {
			closed.set(request.url ?? '', new Promise((resolve) => response.on('close', resolve)));
			const send = (status: number, headers: Record<string, string>, body: Buffer | string = '') => {
				response.writeHead(status, headers);
				response.end(body);
			};
			switch (request.url) {
				case '/page': {
					send(200, { 'content-type': 'text/html' }, `<p>${String(request.headers['user-agent'])}</p>`);
					return;
				}
				case '/gzip': {
					send(200, { 'content-encoding': 'gzip' }, gzipSync('zipped'));
					return;
				}
				case '/x-gzip': {
					send(200, { 'content-encoding': 'X-Gzip' }, gzipSync('old zipped'));
					return;
				}
				case '/br': {
					send(200, { 'content-encoding': 'br' }, brotliCompressSync('brotli'));
					return;
				}
				case '/deflate': {
					send(200, { 'content-encoding': 'deflate' }, deflateSync('deflated'));
					return;
				}
				case '/redirect': {
					send(302, { location: '/page' });
					return;
				}
				case '/loop': {
					send(302, { location: '/loop' });
					return;
				}
				case '/nowhere': {
					send(301, {});
					return;
				}
				case '/outside': {
					send(302, { location: 'file:///etc/passwd' });
					return;
				}
				case '/big': {
					send(200, {}, 'x'.repeat(2000));
					return;
				}
				case '/big-declared': {
					response.writeHead(200, { 'content-length': '5000' });
					response.end('x'.repeat(5000));
					return;
				}
				case '/exact': {
					response.writeHead(200, { 'content-length': '1000' });
					response.end('x'.repeat(1000));
					return;
				}
				case '/lying': {
					response.writeHead(200, { 'content-length': '5000' });
					response.write('x'.repeat(10));
					return;
				}
				case '/multiple': {
					send(300, { location: '/page' });
					return;
				}
				case '/bad': {
					send(400, {});
					return;
				}
				case '/headers': {
					send(200, { 'content-type': 'application/json' }, JSON.stringify(request.headers));
					return;
				}
				case '/redirect-big': {
					send(302, { location: '/page' }, big);
					return;
				}
				case '/bad-big': {
					send(500, {}, big);
					return;
				}
				case '/gzip-open': {
					response.writeHead(200, { 'content-encoding': 'gzip' });
					const zip = createGzip();
					zip.pipe(response);
					zip.write('x'.repeat(5000), () => {
						zip.flush();
					});
					return;
				}
				case '/gzip-cut':
				case '/deflate-cut':
				case '/plain-cut': {
					const kind = request.url.slice(1, -4);
					const text = Buffer.from('x'.repeat(200) + 'y'.repeat(200));
					const packs = new Map<string, (body: Buffer) => Buffer>([
						['gzip', gzipSync],
						['deflate', deflateSync]
					]);
					const full = packs.get(kind)?.(text) ?? text;
					response.writeHead(200, kind === 'plain' ? {} : { 'content-encoding': kind });
					response.write(full.subarray(0, full.length >> 1), () => response.destroy());
					return;
				}
				case '/broken-gzip': {
					send(200, { 'content-encoding': 'gzip' }, 'not gzip at all');
					return;
				}
				case '/slow': {
					setTimeout(() => {
						send(200, {}, 'late');
					}, 500);
					return;
				}
				default: {
					send(404, {});
					return;
				}
			}
		});
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
		base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
	});
	afterAll(() => {
		server.closeAllConnections();
		server.close();
	});

	const options = { allowPrivate: true, maxBytes: 1000, accept: 'text/html' };

	it('downloads pages', async () => {
		const page = await safeFetch(`${base}/page`, options);
		expect(page).toMatchObject({ url: `${base}/page`, contentType: 'text/html' });
		expect(page.body.toString()).toBe('<p>Mozilla/5.0 (compatible; SousRecipeImporter/1.0)</p>');
		const unknownType = await safeFetch(`${base}/big`, { ...options, maxBytes: 2000 });
		expect(unknownType.contentType).toBe('');
	});

	it('sends a plain GET with the expected headers', async () => {
		const page = await safeFetch(`${base}/headers`, options);
		const sent: unknown = JSON.parse(page.body.toString());
		expect(sent).toMatchObject({ accept: 'text/html', 'accept-encoding': 'gzip, deflate, br', 'accept-language': 'en, nl;q=0.9, *;q=0.5' });
	});

	it('uses TLS for https addresses', async () => {
		const error = await failure(safeFetch(`${base.replace('http:', 'https:')}/page`, options));
		expect(error).toMatchObject({ status: 502 });
		expect(error.message).toContain('Could not load 127.0.0.1');
	});

	it('reports a broken compressed answer', async () => {
		const error = await failure(safeFetch(`${base}/broken-gzip`, options));
		expect(error).toMatchObject({ name: 'ImportError', status: 502 });
		expect(error.message).toMatch(/^Could not load 127\.0\.0\.1: ./v);
	});

	it.each(['/gzip-cut', '/deflate-cut', '/plain-cut'])('fails at once with 502 when the connection drops during %s', async (path) => {
		const started = Date.now();
		const error = await failure(safeFetch(`${base}${path}`, { ...options, timeoutMs: 5000 }));
		expect(error).toMatchObject({ name: 'ImportError', status: 502 });
		expect(error.message).toMatch(/^Could not load 127\.0\.0\.1: ./v);
		expect(Date.now() - started).toBeLessThan(2000);
	});

	it('does not leave connections open after redirects, errors and oversized downloads', async () => {
		const redirected = await safeFetch(`${base}/redirect-big`, options);
		expect(redirected.url).toBe(`${base}/page`);
		await serverDone('/redirect-big');
		await expect(safeFetch(`${base}/bad-big`, options)).rejects.toThrow('The site answered with HTTP 500');
		await serverDone('/bad-big');
		await expect(safeFetch(`${base}/lying`, options)).rejects.toMatchObject({ status: 413 });
		await serverDone('/lying');
		await expect(safeFetch(`${base}/gzip-open`, options)).rejects.toMatchObject({ status: 413 });
		await serverDone('/gzip-open');
	});

	it('unpacks compressed answers', async () => {
		for (const [path, text] of [
			['gzip', 'zipped'],
			['x-gzip', 'old zipped'],
			['br', 'brotli'],
			['deflate', 'deflated']
		]) {
			const page = await safeFetch(`${base}/${path}`, options);
			expect(page.body.toString()).toBe(text);
		}
	});

	it('follows redirects, but not forever', async () => {
		const once = await safeFetch(`${base}/redirect`, options);
		expect(once.url).toBe(`${base}/page`);
		const multiple = await safeFetch(`${base}/multiple`, options);
		expect(multiple.url).toBe(`${base}/page`);
		await expect(safeFetch(`${base}/loop`, options)).rejects.toThrow('The page redirected too many times');
		await expect(safeFetch(`${base}/redirect`, { ...options, maxRedirects: 0 })).rejects.toThrow('too many times');
		await expect(safeFetch(`${base}/nowhere`, options)).rejects.toThrow('HTTP 301 but no new address');
		await expect(safeFetch(`${base}/outside`, options)).rejects.toThrow('Only http and https');
	});

	it('stops at errors, size limits and timeouts', async () => {
		await expect(safeFetch(`${base}/missing`, options)).rejects.toMatchObject({ message: 'The site answered with HTTP 404', status: 502 });
		await expect(safeFetch(`${base}/big`, options)).rejects.toMatchObject({ message: 'That download is too large', status: 413 });
		await expect(safeFetch(`${base}/big-declared`, options)).rejects.toMatchObject({ status: 413 });
		await expect(safeFetch(`${base}/lying`, { ...options, timeoutMs: 2000 })).rejects.toMatchObject({
			message: 'That download is too large',
			status: 413
		});
		const exact = await safeFetch(`${base}/exact`, options);
		expect(exact.body).toHaveLength(1000);
		await expect(safeFetch(`${base}/bad`, options)).rejects.toMatchObject({ message: 'The site answered with HTTP 400', status: 502 });
		const larger = await safeFetch(`${base}/big`, { ...options, maxBytes: 2000 });
		expect(larger.body).toHaveLength(2000);
		await expect(safeFetch(`${base}/slow`, { ...options, timeoutMs: 100 })).rejects.toMatchObject({
			status: 504,
			message: '127.0.0.1 took too long to answer'
		});
		const refused = await failure(safeFetch('http://127.0.0.1:1/', options));
		expect(refused).toMatchObject({ status: 502 });
		expect(refused.message).toContain('Could not load 127.0.0.1');
	});

	it('refuses private addresses, also behind DNS names', async () => {
		await expect(safeFetch(`${base}/page`, { ...options, allowPrivate: false })).rejects.toMatchObject({ status: 403 });
		const port = String((server.address() as AddressInfo).port);
		await expect(safeFetch(`http://localhost:${port}/page`, { ...options, allowPrivate: false })).rejects.toMatchObject({
			status: 403,
			message: "localhost is on a private network, so it can't be imported from"
		});
		const local = await safeFetch(`http://localhost:${port}/page`, options);
		expect(local.body.length).toBeGreaterThan(0);
		await expect(safeFetch('https://name.invalid/', options)).rejects.toMatchObject({ status: 502 });
	});
});
