import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import type { Readable } from 'node:stream';
import { ImportError } from './errors';

const privateRanges = new BlockList();
for (const [network, prefix] of [
	['0.0.0.0', 8],
	['10.0.0.0', 8],
	['100.64.0.0', 10],
	['127.0.0.0', 8],
	['169.254.0.0', 16],
	['172.16.0.0', 12],
	['192.0.0.0', 24],
	['192.0.2.0', 24],
	['192.168.0.0', 16],
	['198.18.0.0', 15],
	['198.51.100.0', 24],
	['203.0.113.0', 24],
	['224.0.0.0', 4],
	['240.0.0.0', 4]
] as const) {
	privateRanges.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
	['::', 127],
	['64:ff9b::', 96],
	['100::', 64],
	['2001:db8::', 32],
	['fc00::', 7],
	['fe80::', 10],
	['ff00::', 8]
] as const) {
	privateRanges.addSubnet(network, prefix, 'ipv6');
}

/** True for addresses on the public internet; false for loopback, private, link-local and reserved ranges. */
export function isPublicAddress(address: string): boolean {
	const plain = address.replace(/^\[|\]$/g, '');
	const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(plain);
	if (mapped) return isPublicAddress(mapped[1]);
	const type = isIP(plain);
	if (type === 0) return false;
	return !privateRanges.check(plain, type === 6 ? 'ipv6' : 'ipv4');
}

export interface FetchOptions {
	allowPrivate: boolean;
	maxBytes: number;
	accept: string;
	timeoutMs?: number;
	maxRedirects?: number;
}

export interface FetchedPage {
	url: string;
	contentType: string;
	body: Buffer;
}

type LookupCallback = (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

function guardedLookup(allowPrivate: boolean) {
	return (hostname: string, options: { all?: boolean }, callback: LookupCallback) => {
		dnsLookup(hostname, { all: true }, (error, addresses) => {
			if (error) return callback(error, []);
			const bad = addresses.find((a) => !isPublicAddress(a.address));
			if (!allowPrivate && bad) {
				return callback(Object.assign(new ImportError(`${hostname} is on a private network, so it can't be imported from`, 403), { code: 'EPRIVATE' }), []);
			}
			if (options.all) callback(null, addresses);
			else callback(null, addresses[0].address, addresses[0].family);
		});
	};
}

function decode(response: IncomingMessage): Readable {
	switch ((response.headers['content-encoding'] ?? '').toLowerCase()) {
		case 'gzip':
		case 'x-gzip':
			return response.pipe(createGunzip());
		case 'deflate':
			return response.pipe(createInflate());
		case 'br':
			return response.pipe(createBrotliDecompress());
		default:
			return response;
	}
}

function once(url: URL, options: FetchOptions, signal: AbortSignal): Promise<{ status: number; location: string | null; page: FetchedPage | null }> {
	return new Promise((resolve, reject) => {
		const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(
			url,
			{
				method: 'GET',
				headers: {
					accept: options.accept,
					'accept-encoding': 'gzip, deflate, br',
					'accept-language': 'en, nl;q=0.9, *;q=0.5',
					'user-agent': 'Mozilla/5.0 (compatible; SousRecipeImporter/1.0)'
				},
				lookup: guardedLookup(options.allowPrivate) as never,
				signal
			},
			(response) => {
				const status = response.statusCode ?? 0;
				if (status >= 300 && status < 400) {
					response.resume();
					return resolve({ status, location: response.headers.location ?? null, page: null });
				}
				if (status < 200 || status >= 300) {
					response.resume();
					return reject(new ImportError(`The site answered with HTTP ${status}`, 502));
				}
				const declared = Number(response.headers['content-length'] ?? 0);
				if (declared > options.maxBytes) {
					response.destroy();
					return reject(new ImportError('That download is too large', 413));
				}
				const chunks: Buffer[] = [];
				let size = 0;
				const body = decode(response);
				body.on('data', (chunk: Buffer) => {
					size += chunk.length;
					if (size > options.maxBytes) {
						body.destroy();
						response.destroy();
						reject(new ImportError('That download is too large', 413));
						return;
					}
					chunks.push(chunk);
				});
				body.on('error', (error) => reject(error));
				body.on('end', () =>
					resolve({ status, location: null, page: { url: url.href, contentType: response.headers['content-type'] ?? '', body: Buffer.concat(chunks) } })
				);
			}
		);
		request.on('error', (error) => reject(error instanceof ImportError ? error : new ImportError(`Could not load ${url.hostname}: ${error.message}`, 502)));
		request.end();
	});
}

export function checkUrl(input: string, allowPrivate: boolean): URL {
	let url: URL;
	try {
		url = new URL(input.trim());
	} catch {
		throw new ImportError('That is not a web address', 400);
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ImportError('Only http and https addresses can be imported', 400);
	const host = url.hostname.replace(/^\[|\]$/g, '');
	if (!allowPrivate && isIP(host) !== 0 && !isPublicAddress(host)) {
		throw new ImportError(`${url.hostname} is on a private network, so it can't be imported from`, 403);
	}
	url.username = '';
	url.password = '';
	url.hash = '';
	return url;
}

/**
 * Downloads a page or image from the public internet. Private and loopback addresses are refused,
 * also after DNS lookups and redirects, so imports can't be used to reach the cluster's own services.
 */
export async function safeFetch(input: string, options: FetchOptions): Promise<FetchedPage> {
	let url = checkUrl(input, options.allowPrivate);
	const signal = AbortSignal.timeout(options.timeoutMs ?? 20_000);
	const maxRedirects = options.maxRedirects ?? 5;
	for (let redirects = 0; ; redirects++) {
		let result;
		try {
			result = await once(url, options, signal);
		} catch (error) {
			if (signal.aborted) throw new ImportError(`${url.hostname} took too long to answer`, 504);
			throw error;
		}
		if (result.page) return result.page;
		if (!result.location) throw new ImportError(`The site answered with HTTP ${result.status} but no new address`, 502);
		if (redirects >= maxRedirects) throw new ImportError('The page redirected too many times', 502);
		url = checkUrl(new URL(result.location, url).href, options.allowPrivate);
	}
}
