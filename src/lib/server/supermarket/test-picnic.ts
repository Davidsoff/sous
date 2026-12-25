import { randomBytes } from 'node:crypto';
import nodePath from 'node:path';
import { onTestFinished } from 'vitest';
import { temporaryDirectory } from '../test-helpers';
import { openPicnicConnection, type PicnicConnection } from '.';
import type { Product } from '../../cooklang/supermarket';
import { PicnicError, type OpenPicnic, type PicnicClientOptions } from './picnic-client';

export const EMAIL = 'cook@example.com';
export const PASSWORD = ' pass-WORD-1 ';
export const CODE = '482913';

// A Picnic that needs no network. It knows one account, and each sign-in gives new session keys.
export function fakePicnic({ needsCode = true } = {}) {
	const opened: PicnicClientOptions[] = [];
	// Each request, with the session key that the client had at the start.
	const requests: string[] = [];
	// Set `error` to make the next request fail.
	const next: { error?: Error } = {};
	// Runs while Picnic adds a product. Throw to refuse it.
	const during: { add?: (productId: string) => Promise<void> } = {};
	// Each search gives these products.
	const products: Product[] = [];
	let signIns = 0;
	const answer = (request: string): Promise<void> => {
		requests.push(request);
		const { error } = next;
		delete next.error;
		return error ? Promise.reject(error) : Promise.resolve();
	};
	const open: OpenPicnic = (options) => {
		opened.push(options);
		const from = `with ${options.sessionKey ?? 'no key'}`;
		return {
			async signIn(email, password) {
				await answer(`sign in ${from}`);
				if (email !== EMAIL || password !== PASSWORD) throw new PicnicError('wrong-password');
				signIns += 1;
				await options.onSessionKey(`KEY-${String(signIns)}${needsCode ? '-before-code' : ''}`);
				return { needsCode };
			},
			async sendCode() {
				await answer('send code');
			},
			async confirmCode(code) {
				await answer('confirm code');
				if (code !== CODE) throw new PicnicError('wrong-code');
				await options.onSessionKey(`KEY-${String(signIns)}`);
			},
			async signOut() {
				await answer(`sign out ${from}`);
				// A late response with a new key must not bring the connection back.
				await options.onSessionKey('KEY-after-sign-out');
			},
			async search(words) {
				await answer(`search "${words}"`);
				return [...products];
			},
			async addToBasket(productId, packCount) {
				await answer(`add ${String(packCount)} x ${productId}`);
				await during.add?.(productId);
			}
		};
	};
	return { open, opened, requests, next, during, products };
}

export function testSecrets(): { key: Buffer; dir: string } {
	const { dir, cleanup } = temporaryDirectory();
	onTestFinished(cleanup);
	return { key: randomBytes(32), dir: nodePath.join(dir, 'secrets') };
}

// For the tests that do not use Picnic.
export const NO_PICNIC = await openPicnicConnection({ key: null, dir: null }, fakePicnic().open);

export function testPicnic(fake = fakePicnic()): Promise<PicnicConnection> {
	return openPicnicConnection(testSecrets(), fake.open);
}
