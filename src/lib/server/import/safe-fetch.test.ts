import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync, brotliCompressSync, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ImportError } from './errors';
import { checkUrl, isPublicAddress, safeFetch } from './safe-fetch';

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

describe('safeFetch', () => {
	let server: Server;
	let base: string;
	beforeAll(async () => {
		server = createServer((req, res) => {
			const send = (status: number, headers: Record<string, string>, body: Buffer | string = '') => {
				res.writeHead(status, headers);
				res.end(body);
			};
			switch (req.url) {
				case '/page':
					return send(200, { 'content-type': 'text/html' }, `<p>${req.headers['user-agent']}</p>`);
				case '/gzip':
					return send(200, { 'content-encoding': 'gzip' }, gzipSync('zipped'));
				case '/br':
					return send(200, { 'content-encoding': 'br' }, brotliCompressSync('brotli'));
				case '/deflate':
					return send(200, { 'content-encoding': 'deflate' }, deflateSync('deflated'));
				case '/redirect':
					return send(302, { location: '/page' });
				case '/loop':
					return send(302, { location: '/loop' });
				case '/nowhere':
					return send(301, {});
				case '/outside':
					return send(302, { location: 'file:///etc/passwd' });
				case '/big':
					return send(200, {}, 'x'.repeat(2000));
				case '/big-declared':
					res.writeHead(200, { 'content-length': '5000' });
					return res.end('x'.repeat(5000));
				case '/exact':
					res.writeHead(200, { 'content-length': '1000' });
					return res.end('x'.repeat(1000));
				case '/lying':
					res.writeHead(200, { 'content-length': '5000' });
					return res.write('x'.repeat(10));
				case '/multiple':
					return send(300, { location: '/page' });
				case '/bad':
					return send(400, {});
				case '/slow':
					return setTimeout(() => send(200, {}, 'late'), 500);
				default:
					return send(404, {});
			}
		});
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
		base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	});
	afterAll(() => {
		server.close();
	});

	const options = { allowPrivate: true, maxBytes: 1000, accept: 'text/html' };

	it('downloads pages', async () => {
		const page = await safeFetch(`${base}/page`, options);
		expect(page).toMatchObject({ url: `${base}/page`, contentType: 'text/html' });
		expect(page.body.toString()).toBe('<p>Mozilla/5.0 (compatible; SousRecipeImporter/1.0)</p>');
	});

	it('unpacks compressed answers', async () => {
		expect((await safeFetch(`${base}/gzip`, options)).body.toString()).toBe('zipped');
		expect((await safeFetch(`${base}/br`, options)).body.toString()).toBe('brotli');
		expect((await safeFetch(`${base}/deflate`, options)).body.toString()).toBe('deflated');
	});

	it('follows redirects, but not forever', async () => {
		expect((await safeFetch(`${base}/redirect`, options)).url).toBe(`${base}/page`);
		expect((await safeFetch(`${base}/multiple`, options)).url).toBe(`${base}/page`);
		await expect(safeFetch(`${base}/loop`, options)).rejects.toThrow('The page redirected too many times');
		await expect(safeFetch(`${base}/redirect`, { ...options, maxRedirects: 0 })).rejects.toThrow('too many times');
		await expect(safeFetch(`${base}/nowhere`, options)).rejects.toThrow('HTTP 301 but no new address');
		await expect(safeFetch(`${base}/outside`, options)).rejects.toThrow('Only http and https');
	});

	it('stops at errors, size limits and timeouts', async () => {
		await expect(safeFetch(`${base}/missing`, options)).rejects.toMatchObject({ message: 'The site answered with HTTP 404', status: 502 });
		await expect(safeFetch(`${base}/big`, options)).rejects.toMatchObject({ message: 'That download is too large', status: 413 });
		await expect(safeFetch(`${base}/big-declared`, options)).rejects.toMatchObject({ status: 413 });
		await expect(safeFetch(`${base}/lying`, { ...options, timeoutMs: 2000 })).rejects.toMatchObject({ message: 'That download is too large', status: 413 });
		expect((await safeFetch(`${base}/exact`, options)).body.length).toBe(1000);
		await expect(safeFetch(`${base}/bad`, options)).rejects.toThrow('The site answered with HTTP 400');
		expect((await safeFetch(`${base}/big`, { ...options, maxBytes: 2000 })).body.length).toBe(2000);
		await expect(safeFetch(`${base}/slow`, { ...options, timeoutMs: 100 })).rejects.toMatchObject({ status: 504 });
		await expect(safeFetch('http://127.0.0.1:1/', options)).rejects.toMatchObject({ status: 502, message: expect.stringContaining('Could not load 127.0.0.1') });
	});

	it('refuses private addresses, also behind DNS names', async () => {
		await expect(safeFetch(`${base}/page`, { ...options, allowPrivate: false })).rejects.toMatchObject({ status: 403 });
		const port = (server.address() as AddressInfo).port;
		await expect(safeFetch(`http://localhost:${port}/page`, { ...options, allowPrivate: false })).rejects.toMatchObject({
			status: 403,
			message: "localhost is on a private network, so it can't be imported from"
		});
		expect((await safeFetch(`http://localhost:${port}/page`, options)).body.length).toBeGreaterThan(0);
		await expect(safeFetch('http://name.invalid/', options)).rejects.toMatchObject({ status: 502 });
	});
});
