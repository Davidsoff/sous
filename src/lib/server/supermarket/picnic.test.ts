import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import nodePath from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lastCommit, storeWith } from '../../../routes/test-route';
import { addLooseItems, setQuantity, shoppingView } from '../shopping';
import { alice, directoryOf, failure, git } from '../test-helpers';
import {
	acceptProduct,
	basketReview,
	confirmFill,
	fillBasket,
	matchProduct,
	searchProducts,
	connectPicnic,
	confirmPicnicCode,
	disconnectPicnic,
	openPicnicConnection,
	setSupermarket,
	picnicStatus,
	type PicnicConnection
} from '.';
import { neededAmounts, type BasketReview, type ReviewedItem } from '../../cooklang/supermarket';
import { PicnicError } from './picnic-client';
import { CODE, EMAIL, fakePicnic, PASSWORD, testSecrets } from './test-picnic';

const ON = { 'config/sous.toml': 'supermarkets = ["picnic"]\n' };
const CONNECTED = { state: 'connected', problem: null, blockedUntil: null };
const CODE_SENT = { state: 'code-sent', problem: null, blockedUntil: null };
const DISCONNECTED = { state: 'disconnected', problem: null, blockedUntil: null };

const LIST = { '.shopping-list': 'melk{1%l}\nmilk{}\n', 'config/aisle.conf': '' };
const MILK = { id: 's1', name: 'Campina Halfvolle melk', packSize: '1 liter', price: 1.29 };
const BLOCKED = 'Picnic blocks Sous at the moment. Try again in one hour.';

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

async function setup({ fake = fakePicnic(), files = {} }: { fake?: ReturnType<typeof fakePicnic>; files?: Record<string, string> } = {}) {
	const store = await storeWith({ ...ON, ...files });
	const secrets = testSecrets();
	const file = nodePath.join(secrets.dir, 'picnic.enc');
	const start = (changes: Partial<typeof secrets> = {}) => openPicnicConnection({ ...secrets, ...changes }, fake.open);
	const picnic = await start();
	const signIn = async (connection: PicnicConnection = picnic) => {
		await connectPicnic(store, connection, EMAIL, PASSWORD);
		await confirmPicnicCode(store, connection, CODE);
	};
	const sources = { picnic, productFile: async () => ({ products: null, problem: 'No file' }) } as const;
	const review = () => basketReview(store, sources, 'picnic');
	const search = (key: string, words: string | null = null) => searchProducts(store, sources, 'picnic', key, words);
	return { ...fake, store, secrets, file, start, picnic, signIn, sources, review, search };
}

describe('connect Picnic', () => {
	it('signs in with the password and the code, and stays connected after a restart with the same device id', async () => {
		const { store, picnic, start, opened, requests } = await setup();
		expect(picnicStatus(picnic)).toEqual(DISCONNECTED);
		await connectPicnic(store, picnic, EMAIL, PASSWORD);
		expect(picnicStatus(picnic)).toEqual(CODE_SENT);
		await confirmPicnicCode(store, picnic, CODE);
		expect(picnicStatus(picnic)).toEqual(CONNECTED);

		expect(picnicStatus(await start())).toEqual(CONNECTED);
		expect(opened.map((options) => options.sessionKey)).toEqual([null, 'KEY-1']);
		expect(opened.at(0)?.deviceId).toMatch(/^[0-9A-F]{16}$/v);
		expect(opened.at(1)?.deviceId).toBe(opened.at(0)?.deviceId);
		expect(requests).toEqual(['sign in with no key', 'send code', 'confirm code']);
	});

	it('is connected at once if Picnic asks for no code', async () => {
		const { store, picnic, requests } = await setup({ fake: fakePicnic({ needsCode: false }) });
		await connectPicnic(store, picnic, EMAIL, PASSWORD);
		expect(picnicStatus(picnic)).toEqual(CONNECTED);
		expect(requests).toEqual(['sign in with no key']);
	});

	it('gives a message of its own for a wrong password and for a wrong code, and lets the user try again', async () => {
		const { store, picnic } = await setup();
		expect(await failure(connectPicnic(store, picnic, EMAIL, 'wrong'))).toMatchObject({
			status: 400,
			message: 'Picnic does not accept this email address and password. Correct them and try again.'
		});
		expect(picnicStatus(picnic)).toEqual(DISCONNECTED);
		await connectPicnic(store, picnic, EMAIL, PASSWORD);
		expect(await failure(confirmPicnicCode(store, picnic, '000000'))).toMatchObject({
			status: 400,
			message: 'Picnic does not accept this code. Check the text message and try again.'
		});
		await confirmPicnicCode(store, picnic, CODE);
		expect(picnicStatus(picnic)).toEqual(CONNECTED);
	});

	it('forgets a sign-in without a code after 10 minutes, and writes nothing before the code', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		const { store, picnic, file } = await setup();
		await connectPicnic(store, picnic, EMAIL, PASSWORD);
		expect(existsSync(file)).toBe(false);
		vi.advanceTimersByTime(5 * 60_000);
		// A new sign-in starts the 10 minutes again.
		await connectPicnic(store, picnic, EMAIL, PASSWORD);
		vi.advanceTimersByTime(10 * 60_000 - 1);
		expect(picnicStatus(picnic)).toEqual(CODE_SENT);
		vi.advanceTimersByTime(1);
		expect(picnicStatus(picnic)).toEqual(DISCONNECTED);
		expect(await failure(confirmPicnicCode(store, picnic, CODE))).toMatchObject({
			status: 409,
			message: 'No Picnic sign-in waits for a code. A sign-in stops after 10 minutes. Start again with the email address and the password.'
		});
	});

	it('refuses a second sign-in while Picnic is connected, also one that started at the same moment', async () => {
		const { store, picnic, requests } = await setup({ fake: fakePicnic({ needsCode: false }) });
		const results = await Promise.allSettled([
			connectPicnic(store, picnic, EMAIL, PASSWORD),
			connectPicnic(store, picnic, EMAIL, PASSWORD)
		]);
		// Each call reads the settings first, so either one can be the first at Picnic.
		expect(results.toSorted((a, b) => a.status.localeCompare(b.status))).toMatchObject([
			{ status: 'fulfilled' },
			{ status: 'rejected', reason: { status: 409, message: 'Picnic is already connected. Disconnect it first.' } }
		]);
		expect(requests).toHaveLength(1);
	});

	it('sends nothing to Picnic while Picnic is off', async () => {
		const { picnic, requests } = await setup();
		const off = await storeWith({});
		for (const attempt of [() => connectPicnic(off, picnic, EMAIL, PASSWORD), () => confirmPicnicCode(off, picnic, CODE)])
			expect(await failure(attempt())).toMatchObject({ status: 409, message: 'Picnic is off. Turn it on in Settings.' });
		expect(requests).toEqual([]);
	});
});

describe('disconnect Picnic', () => {
	it('deletes the session key, signs out and keeps the device id', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { store, picnic, start, signIn, opened, requests } = await setup();
		await signIn();
		await disconnectPicnic(picnic);
		expect(picnicStatus(picnic)).toEqual(DISCONNECTED);
		expect(requests.at(-1)).toBe('sign out with no key');
		const restarted = await start();
		expect(picnicStatus(restarted)).toEqual(DISCONNECTED);
		await connectPicnic(store, restarted, EMAIL, PASSWORD);
		expect(opened.map((options) => options.sessionKey)).toEqual([null, null]);
		expect(opened.at(1)?.deviceId).toBe(opened.at(0)?.deviceId);

		// A stop of the sign-in sends nothing.
		const sent = requests.length;
		await disconnectPicnic(restarted);
		expect(picnicStatus(restarted)).toEqual(DISCONNECTED);
		expect(requests).toHaveLength(sent);
		expect(warn).not.toHaveBeenCalled();
	});

	it('is disconnected also if the sign-out at Picnic fails, and logs why', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { picnic, start, signIn, next } = await setup();
		await signIn();
		next.error = new PicnicError('blocked');
		await disconnectPicnic(picnic);
		expect(picnicStatus(picnic).state).toBe('disconnected');
		expect(picnicStatus(await start())).toMatchObject({ state: 'disconnected' });
		expect(warn.mock.calls).toEqual([
			['Sous deleted the Picnic session key, but it could not sign out at Picnic: Picnic blocks Sous at the moment. Try again in one hour.']
		]);
	});
});

describe('the session key', () => {
	it('is stored again when a later response of Picnic has a new one, but not after a disconnect', async () => {
		const { picnic, start, signIn, opened } = await setup();
		await signIn();
		await opened.at(0)?.onSessionKey('KEY-new');
		await start();
		expect(opened.at(-1)?.sessionKey).toBe('KEY-new');
		await disconnectPicnic(picnic);
		await opened.at(0)?.onSessionKey('KEY-late');
		expect(picnicStatus(await start())).toEqual(DISCONNECTED);
	});

	it('is only in a file that nobody can read without the key', async () => {
		const logs = (['log', 'warn', 'error', 'info', 'debug'] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
		const { store, picnic, secrets, file, signIn, opened, products, review, search, next } = await setup({ files: LIST });
		await signIn();
		products.push(MILK);
		const answers = [await search('milk', 'melk')];
		next.error = new PicnicError('no-answer');
		const errors = [await failure(search('milk', 'kaas'))];
		const first = readFileSync(file);
		await opened.at(0)?.onSessionKey('KEY-1');
		const files = [first, readFileSync(file)].map((content) => content.toString('latin1'));
		expect(files[0]).not.toBe(files[1]);
		await store.flush();
		const history = git(directoryOf(store), 'log', '-p', '--all');
		const status = JSON.stringify(picnicStatus(picnic));
		const responses = JSON.stringify([answers, String(errors), await review()]);
		for (const text of [...files, history, status, JSON.stringify(picnic), responses])
			for (const secret of ['KEY-1', PASSWORD, CODE, EMAIL, opened.at(0)?.deviceId ?? '']) expect(text).not.toContain(secret);
		for (const log of logs) expect(log).not.toHaveBeenCalled();
		expect(readdirSync(secrets.dir)).toEqual(['picnic.enc']);
		expect(statSync(file).mode & 0o777).toBe(0o600);
		expect(statSync(secrets.dir).mode & 0o777).toBe(0o700);
	});

	it('counts as not connected with a different key or a changed file, and a new sign-in repairs it', async () => {
		const { file, start, signIn, opened } = await setup();
		await signIn();
		const problem =
			'Sous cannot read the saved Picnic connection. The encryption key is different, or the file is damaged. Connect Picnic again, or put the old key back.';
		const other = randomBytes(32);
		const different = await start({ key: other });
		expect(picnicStatus(different)).toEqual({ ...DISCONNECTED, problem });
		expect(picnicStatus(await start())).toEqual(CONNECTED);

		const content = readFileSync(file);
		const changed = Buffer.from(content);
		changed.writeUInt8(changed.readUInt8(changed.length - 1) ^ 1, changed.length - 1);
		for (const damaged of [changed, Buffer.alloc(0)]) {
			writeFileSync(file, damaged);
			expect(picnicStatus(await start())).toEqual({ ...DISCONNECTED, problem });
		}
		await signIn(different);
		expect(picnicStatus(different)).toEqual(CONNECTED);
		expect(picnicStatus(await start({ key: other }))).toEqual(CONNECTED);
		expect(opened.at(-1)?.sessionKey).toBe('KEY-2');
	});

	it('gives a clear problem when Sous cannot write the file, and never says disconnected while the key is on the disk', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { store, picnic, secrets, file, start, signIn, opened, requests } = await setup();
		await signIn();
		const content = readFileSync(file);
		const block = () => {
			rmSync(secrets.dir, { recursive: true });
			writeFileSync(secrets.dir, '');
		};
		block();
		const problem = 'Sous cannot save the Picnic connection (EEXIST). Check SECRETS_DIR on the server.';
		await opened.at(0)?.onSessionKey('KEY-new');
		expect(picnicStatus(picnic)).toEqual({ ...CONNECTED, problem });
		expect(error.mock.calls).toEqual([[problem]]);

		expect(await failure(disconnectPicnic(picnic))).toMatchObject({ status: 500, message: problem });
		expect(picnicStatus(picnic)).toMatchObject({ state: 'connected' });
		expect(requests).not.toContain('sign out with no key');

		const unreadable = await start();
		expect(picnicStatus(unreadable)).toEqual({
			...DISCONNECTED,
			problem: 'Sous cannot read the saved Picnic connection (ENOTDIR). Check SECRETS_DIR on the server.'
		});
		expect(await failure(signIn(unreadable))).toMatchObject({ status: 500, message: problem });
		expect(picnicStatus(unreadable)).toMatchObject({ state: 'disconnected' });

		rmSync(secrets.dir);
		await opened.at(0)?.onSessionKey('KEY-newer');
		expect(picnicStatus(picnic)).toEqual(CONNECTED);
		expect(readFileSync(file).equals(content)).toBe(false);
		await disconnectPicnic(picnic);
		expect(await failure(connectPicnic(store, picnic, EMAIL, ''))).toMatchObject({ status: 400 });
	});

	it('needs both operator settings, and says which one is missing', async () => {
		const { store, start, requests } = await setup();
		const cases = [
			[{ key: null }, 'Sous has no encryption key for the Picnic session key. Set SECRETS_KEY_FILE on the server.'],
			[{ dir: null }, 'Sous has no folder for the Picnic session key. Set SECRETS_DIR on the server.']
		] as const;
		for (const [missing, problem] of cases) {
			const picnic = await start(missing as never);
			expect(picnicStatus(picnic)).toEqual({ state: 'unavailable', problem, blockedUntil: null });
			expect(await failure(connectPicnic(store, picnic, EMAIL, PASSWORD))).toMatchObject({ status: 409, message: problem });
		}
		expect(requests).toEqual([]);
	});
});

const proposalsIn = (review: BasketReview) => review.items.map(({ key, product, proposals }) => [key, product?.id ?? null, proposals]);

describe('proposals', () => {
	it('sends nothing for the review, and one request for the same words in one day', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const { signIn, requests, products, review, search } = await setup({ files: LIST });
		products.push(MILK, { ...MILK, id: 's2', name: 'Melk', packSize: '0,5 liter' }, { ...MILK, id: 's3', name: 'Chocolade' });
		await signIn();
		requests.length = 0;
		expect(await review()).toMatchObject({ proposalProblem: null, blockedUntil: null, takesAddress: false });
		expect(proposalsIn(await review())).toEqual([
			['melk', null, null],
			['milk', null, null]
		]);
		expect(requests).toEqual([]);

		const found = { products: [{ id: 's2' }, { id: 's1', price: 1.29 }] };
		expect(await Promise.all([search('melk', ' melk '), search('milk', ' melk ')])).toMatchObject([found, found]);
		expect(proposalsIn(await review())).toMatchObject([
			['melk', null, [{ id: 's2' }, { id: 's1' }]],
			['milk', null, null]
		]);
		vi.advanceTimersByTime(24 * 60 * 60_000 - 1);
		await search('melk', 'Melk');
		expect(requests).toEqual(['search "melk"']);
		vi.advanceTimersByTime(1);
		expect(await review()).toMatchObject({ items: [{ proposals: null }, {}] });
		await search('melk', 'melk');
		expect(requests).toHaveLength(2);
	});

	it('searches with the synonyms in order only if the common name finds no product', async () => {
		const { signIn, requests, products, review, search } = await setup({
			files: { '.shopping-list': 'milk\nsalt\n', 'config/aisle.conf': '[dairy]\nmilk|zuivel|melk|halfvolle melk\n' }
		});
		// Picnic also gives products without the word in their name.
		products.push(MILK, { ...MILK, id: 's3', name: 'Chocolade' });
		await signIn();
		requests.length = 0;
		expect(await search('milk')).toEqual({ products: [MILK] });
		expect(requests).toEqual(['search "milk"', 'search "zuivel"', 'search "melk"']);
		expect(proposalsIn(await review())).toEqual([
			['milk', null, [MILK]],
			['salt', null, null]
		]);
		expect(await search('salt')).toEqual({ products: [] });
		expect(proposalsIn(await review()).at(1)).toEqual(['salt', null, []]);

		products.push({ ...MILK, id: 's4', name: 'Milk' });
		requests.length = 0;
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 24 * 60 * 60_000 });
		expect(await search('milk')).toMatchObject({ products: [{ id: 's4' }] });
		expect(requests).toEqual(['search "milk"']);
	});

	it('keeps the matches of Picnic and Albert Heijn separate, and sends nothing when each item has a match', async () => {
		const { store, signIn, requests, products, review, search, sources, start } = await setup({
			files: {
				...LIST,
				'config/product-matches.toml':
					'[albert-heijn.melk]\nid = "7"\nname = "AH melk"\npack_size = "1 l"\n\n[picnic.milk]\nid = "s9"\nname = "Oude melk"\npack_size = "2 liter"\n'
			}
		});
		products.push({ ...MILK, id: 's0' }, MILK);
		await signIn();
		expect(proposalsIn(await review())).toEqual([
			['melk', null, null],
			['milk', 's9', []]
		]);
		await search('melk', 'melk');
		const accepted = await acceptProduct(store, sources, alice, 'picnic', 'melk', 's1');
		expect(proposalsIn(accepted)).toEqual([
			['melk', 's1', []],
			['milk', 's9', []]
		]);
		expect(accepted.items[0]?.product).toEqual(MILK);
		const file = await store.readData('config/product-matches.toml');
		expect(file).toContain('[albert-heijn.melk]\nid = "7"');
		expect(file).toContain('[picnic.melk]\nid = "s1"\nname = "Campina Halfvolle melk"\npack_size = "1 liter"');

		// A restart forgets the search results, but not the matches.
		requests.length = 0;
		const restarted = { ...sources, picnic: await start() };
		expect(proposalsIn(await basketReview(store, restarted, 'picnic'))).toEqual(proposalsIn(accepted));
		expect(await failure(acceptProduct(store, restarted, alice, 'picnic', 'melk', 's1'))).toMatchObject({
			status: 404,
			message: 'Sous no longer has this search result. Search for the product again.'
		});
		expect(requests).toEqual([]);
	});

	it('refuses the operations of a web link, and a search while Picnic is off', async () => {
		const { store, signIn, sources, requests } = await setup({ files: LIST });
		await signIn();
		requests.length = 0;
		const melk = { key: 'melk', quantities: ['1%l'], optionalQuantities: [] };
		const off = await storeWith(LIST);
		for (const [attempt, message] of [
			[
				() => matchProduct(store, sources, alice, 'picnic', 'melk', 'x'),
				'Picnic has no product addresses. Search for the product instead.'
			],
			[() => confirmFill(store, sources, alice, 'picnic', [melk]), 'A fill at Picnic marks the items as in basket itself.'],
			[
				() => fillBasket(off, sources, alice, 'picnic', [{ ...melk, productId: 's1', packCount: 1 }]),
				'Picnic is off. Turn it on in Settings.'
			],
			[() => searchProducts(off, sources, 'picnic', 'melk', 'melk'), 'Picnic is off. Turn it on in Settings.']
		] as const) {
			expect(await failure(attempt())).toMatchObject({ status: 409, message });
		}
		expect(store.dataExists('.shopping-in-basket')).toBe(false);
		expect(requests).toEqual([]);
	});
});

const LOG = '.shopping-in-basket';
const CHECK = 'Check the basket at Picnic before you fill it again.';

// The eggs and the milk have the same product. The salt is deselected.
const PRODUCTS = new Map<string, [string, number]>([
	['eggs', ['s1', 2]],
	['milk', ['s1', 2]],
	['rice', ['s2', 3]],
	['tea', ['s3', 1]]
]);

async function setupFill() {
	const context = await setup({ files: { '.shopping-list': 'eggs{6}\nmilk{1%l}\nrice{700%g}\nsalt{}\ntea{}\n' } });
	const { store, sources, signIn, requests, review } = context;
	await signIn();
	requests.length = 0;
	const { items } = await review();
	const reviewed = items.map((item): ReviewedItem => {
		const [productId, packCount] = PRODUCTS.get(item.key) ?? [null, 1];
		return { key: item.key, ...neededAmounts(item), productId, packCount };
	});
	const fill = (author = alice) => fillBasket(store, sources, author, 'picnic', reviewed);
	const leftToBuy = async () => {
		const left = await review();
		return left.items.map((item) => item.key);
	};
	return { ...context, fill, leftToBuy };
}

describe('fill the basket at Picnic', () => {
	it('adds each product one time with its pack count, and puts its items in basket as the user', async () => {
		const { store, fill, requests, leftToBuy } = await setupFill();
		expect(await fill()).toEqual({ addedCount: 3, problems: [], notSentCount: 0 });
		expect(requests).toEqual(['add 2 x s1', 'add 3 x s2', 'add 1 x s3']);
		expect(await leftToBuy()).toEqual(['salt']);
		expect(await store.readData(LOG)).toBe('+ picnic eggs{6}\n+ picnic milk{1%l}\n+ picnic rice{700%g}\n+ picnic tea\n');
		expect(await lastCommit(store)).toBe('Alice|Mark items as in basket');
	});

	it('goes on after a refused product, and keeps each item of that product left to buy', async () => {
		const { fill, requests, during, leftToBuy } = await setupFill();
		during.add = async (productId) => {
			if (productId === 's1') throw new PicnicError('product-refused');
			if (productId === 's2') throw new PicnicError('not-in-basket');
		};
		expect(await fill()).toEqual({
			addedCount: 1,
			problems: [
				{ productId: 's1', reason: 'Picnic refused this product. Choose a different product.' },
				{ productId: 's2', reason: `Picnic answered, but the product is not in its basket. ${CHECK}` }
			],
			notSentCount: 0
		});
		expect(requests).toHaveLength(3);
		expect(await leftToBuy()).toEqual(['eggs', 'milk', 'rice', 'salt']);
	});

	it('stops after a block, a refused session key, an unknown result or a disconnect, and never sends a product again', async () => {
		const cases = [
			['blocked', BLOCKED],
			['session-refused', 'Connect Picnic again on the Settings page.'],
			['add-unknown', `Sous got no usable answer from Picnic, so this product can be in the basket. ${CHECK}`]
		] as const;
		for (const [error, reason] of cases) {
			const { fill, requests, during, leftToBuy } = await setupFill();
			during.add = async (productId) => {
				if (productId === 's2') throw new PicnicError(error);
			};
			expect(await fill()).toEqual({
				addedCount: 1,
				problems: [{ productId: 's2', reason: expect.stringContaining(reason) as string }],
				notSentCount: 1
			});
			expect(requests).toEqual(['add 2 x s1', 'add 3 x s2']);
			expect(await leftToBuy()).toEqual(['rice', 'salt', 'tea']);
		}

		const { fill, picnic, requests, during } = await setupFill();
		let disconnected: Promise<void> | undefined;
		during.add = async () => {
			disconnected ??= disconnectPicnic(picnic);
		};
		expect(await fill()).toMatchObject({
			addedCount: 1,
			problems: [{ productId: 's2', reason: 'Picnic is not connected. Connect it on the Settings page.' }],
			notSentCount: 1
		});
		await disconnected;
		expect(requests).toEqual(['add 2 x s1', 'sign out with no key']);
	});

	it('sends nothing more after a user turns Picnic off, also for a fill that waits for its turn', async () => {
		const { store, picnic, fill, requests, during } = await setupFill();
		const off = 'Picnic is off. Turn it on in Settings.';
		const turns = vi.spyOn(picnic.fills, 'run');
		let waiting: Promise<unknown> | undefined;
		during.add = async () => {
			waiting = failure(fill({ name: 'Bob', email: 'bob@test' }));
			await vi.waitFor(() => {
				expect(turns).toHaveBeenCalledTimes(2);
			});
			await setSupermarket(store, alice, 'picnic', false);
		};
		expect(await fill()).toEqual({ addedCount: 1, problems: [{ productId: 's2', reason: off }], notSentCount: 1 });
		expect(await waiting).toMatchObject({ status: 409, message: off });
		expect(requests).toEqual(['add 2 x s1']);
	});

	it('refuses the second of two fills at the same moment, because the first one put the items in basket', async () => {
		const { fill, requests, leftToBuy } = await setupFill();
		const results = await Promise.allSettled([fill(), fill({ name: 'Bob', email: 'bob@test' })]);
		// Each call reads the settings first, so either one can be the first fill.
		expect(results.toSorted((a, b) => a.status.localeCompare(b.status))).toMatchObject([
			{ status: 'fulfilled', value: { addedCount: 3 } },
			{ status: 'rejected', reason: { status: 409, message: 'The shopping list changed after this review. Check the items again.' } }
		]);
		expect(requests).toHaveLength(3);
		expect(await leftToBuy()).toEqual(['salt']);
	});

	it('lets a user change the list during the fill, and keeps the amounts of the review in the log', async () => {
		const { store, fill, during } = await setupFill();
		let saved = '';
		during.add = async (productId) => {
			if (productId === 's2') saved = await store.readData(LOG);
			if (productId !== 's1') return;
			const { entries } = await shoppingView(store);
			await setQuantity(store, alice, entries[0]!.ref, { value: { kind: 'number', value: 4 }, unit: null, scalable: true });
			await addLooseItems(store, alice, ['1 l milk']);
		};
		expect(await fill()).toMatchObject({ addedCount: 3 });
		// Sous saves each product before it sends the next one.
		expect(saved).toBe('+ picnic eggs{6}\n+ picnic milk{1%l}\n');
		expect(await store.readData(LOG)).toBe(`${saved}+ picnic rice{700%g}\n+ picnic tea\n`);
		const { aisles, inBasket } = await shoppingView(store);
		expect(aisles.flatMap((aisle) => aisle.items)).toMatchObject([{ key: 'milk', quantities: [{ value: { value: 1 } }] }, { key: 'salt' }]);
		expect(inBasket.map((item) => item.key)).toEqual(['eggs', 'rice', 'tea']);
	});

	it('stops when Sous cannot save that a product is in the basket, and says that Picnic has it', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { store, fill, requests, during } = await setupFill();
		during.add = async () => {
			mkdirSync(nodePath.join(directoryOf(store), LOG));
		};
		expect(await fill()).toEqual({
			addedCount: 0,
			problems: [{ productId: 's1', reason: `Picnic put this product in the basket, but Sous could not save that. ${CHECK}` }],
			notSentCount: 2
		});
		expect(requests).toHaveLength(1);
		expect(error.mock.calls).toEqual([[expect.stringContaining('EISDIR')]]);
	});
});

describe('a block', () => {
	it('stops each request to Picnic for one hour, and keeps the known matches and results', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T14:00:00Z') });
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { store, picnic, signIn, next, requests, products, review, search, sources } = await setup({
			files: { ...LIST, 'config/aisle.conf': '[dairy]\nmelk\nmilk|zuivel\n' }
		});
		products.push(MILK);
		await signIn();
		await search('melk', 'melk');
		next.error = new PicnicError('blocked');
		// The block also stops the search with the synonym.
		expect(await failure(search('milk'))).toMatchObject({ status: 503, message: BLOCKED });
		expect(requests.at(-1)).toBe('search "milk"');
		const sent = requests.length;
		const blockedUntil = '2026-12-25T15:00:00.000Z';
		expect(await review()).toMatchObject({ proposalProblem: null, blockedUntil, items: [{ proposals: [MILK] }, { proposals: null }] });
		expect(await acceptProduct(store, sources, alice, 'picnic', 'melk', 's1')).toMatchObject({ items: [{}, { product: MILK }] });
		expect(picnicStatus(picnic)).toEqual({ ...CONNECTED, blockedUntil });

		vi.advanceTimersByTime(17 * 60_000 - 1);
		const wait = { status: 503, message: 'Picnic blocks Sous at the moment. Try again in 44 min.' };
		expect(await failure(search('milk', 'milk'))).toMatchObject(wait);
		await disconnectPicnic(picnic);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(await failure(connectPicnic(store, picnic, EMAIL, PASSWORD))).toMatchObject(wait);
		vi.advanceTimersByTime(43 * 60_000);
		expect(await failure(connectPicnic(store, picnic, EMAIL, PASSWORD))).toMatchObject({
			message: expect.stringContaining('in 1 min.') as string
		});
		expect(requests).toHaveLength(sent);

		vi.advanceTimersByTime(1);
		expect(picnicStatus(picnic)).toEqual(DISCONNECTED);
		await signIn();
		await search('milk', 'milk');
		expect(requests.slice(sent)).toEqual(['sign in with no key', 'send code', 'confirm code', 'search "milk"']);
	});

	it('continues after a restart and after a disconnect, also before the first sign-in', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T14:00:00Z') });
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { store, picnic, signIn, start, next, requests, opened, search, file } = await setup({ files: LIST });
		const blockedUntil = '2026-12-25T15:00:00.000Z';
		next.error = new PicnicError('blocked');
		expect(await failure(connectPicnic(store, picnic, EMAIL, PASSWORD))).toMatchObject({ status: 503 });
		const first = await start();
		expect(picnicStatus(first)).toEqual({ ...DISCONNECTED, blockedUntil });
		expect(await failure(connectPicnic(store, first, EMAIL, PASSWORD))).toMatchObject({ status: 503 });
		expect(requests).toHaveLength(1);

		vi.advanceTimersByTime(60 * 60_000);
		expect(picnicStatus(first)).toEqual(DISCONNECTED);
		await signIn();
		next.error = new PicnicError('blocked');
		expect(await failure(search('melk', 'melk'))).toMatchObject({ status: 503 });
		const later = { blockedUntil: '2026-12-25T16:00:00.000Z' };
		expect(picnicStatus(await start())).toEqual({ ...CONNECTED, ...later });
		expect(opened.at(-1)?.sessionKey).toBe('KEY-1');
		await disconnectPicnic(picnic);
		expect(picnicStatus(await start())).toEqual({ ...DISCONNECTED, ...later });

		// Sous keeps a file that it cannot read, because the old encryption key can come back.
		vi.advanceTimersByTime(60 * 60_000);
		const content = readFileSync(file);
		const unreadable = await start({ key: randomBytes(32) });
		next.error = new PicnicError('blocked');
		expect(await failure(connectPicnic(store, unreadable, EMAIL, PASSWORD))).toMatchObject({ status: 503 });
		expect(readFileSync(file).equals(content)).toBe(true);
	});

	it('holds between the steps of a sign-in', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const { store, picnic, next, requests } = await setup();
		await connectPicnic(store, picnic, EMAIL, PASSWORD);
		next.error = new PicnicError('blocked');
		expect(await failure(confirmPicnicCode(store, picnic, CODE))).toMatchObject({ status: 503 });
		expect(await failure(confirmPicnicCode(store, picnic, CODE))).toMatchObject({ status: 503 });
		expect(picnicStatus(picnic).state).toBe('code-sent');
		expect(requests).toEqual(['sign in with no key', 'send code', 'confirm code']);

		vi.advanceTimersByTime(60 * 60_000);
		next.error = new PicnicError('blocked');
		expect(await failure(connectPicnic(store, picnic, EMAIL, PASSWORD))).toMatchObject({ message: BLOCKED });
		expect(await failure(connectPicnic(store, picnic, EMAIL, PASSWORD))).toMatchObject({ status: 503 });
		expect(requests).toHaveLength(4);
	});
});

describe('a refused session key', () => {
	const refused = 'Picnic refused the session key, so Sous deleted it. Connect Picnic again on the Settings page.';

	it('is deleted, and the review and Settings ask the user to connect again', async () => {
		const { picnic, signIn, start, next, requests, review, search } = await setup({ files: LIST });
		const notConnected = 'Picnic is not connected. Connect it on the Settings page.';
		expect(await review()).toMatchObject({ proposalProblem: notConnected });
		expect(await failure(search('melk', 'melk'))).toMatchObject({ status: 409, message: notConnected });
		await signIn();
		next.error = new PicnicError('refused');
		expect(await failure(search('melk', 'melk'))).toMatchObject({ status: 502 });
		expect(picnicStatus(picnic)).toEqual(CONNECTED);

		next.error = new PicnicError('session-refused');
		expect(await failure(search('melk', 'melk'))).toMatchObject({ status: 409, message: refused });
		const sent = requests.length;
		expect(picnicStatus(picnic)).toEqual({ ...DISCONNECTED, problem: refused });
		expect(await review()).toMatchObject({ proposalProblem: refused, blockedUntil: null });
		expect(await failure(search('melk', 'melk'))).toMatchObject({ status: 409, message: refused });
		expect(requests).toHaveLength(sent);
		expect(picnicStatus(await start())).toEqual(DISCONNECTED);

		await signIn();
		expect(picnicStatus(picnic)).toEqual(CONNECTED);
	});

	it('is not used again if Sous cannot change the file, and the log gives the reason', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { picnic, secrets, signIn, next, search } = await setup({ files: LIST });
		await signIn();
		rmSync(secrets.dir, { recursive: true });
		writeFileSync(secrets.dir, '');
		next.error = new PicnicError('session-refused');
		expect(await failure(search('melk', 'melk'))).toMatchObject({ message: refused });
		expect(picnicStatus(picnic)).toEqual({ ...DISCONNECTED, problem: refused });
		expect(error).toHaveBeenCalledTimes(1);
	});
});
