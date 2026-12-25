import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import nodePath from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { storeWith } from '../../../routes/test-route';
import { alice, failure, git } from '../test-helpers';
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
	picnicStatus,
	type PicnicConnection
} from '.';
import type { BasketReview } from '../../cooklang/supermarket';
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
	const search = (key: string, words: string) => searchProducts(store, sources, 'picnic', key, words);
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
		expect(picnicStatus(await start())).toEqual(DISCONNECTED);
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
		const history = git(store.root, 'log', '-p', '--all');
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
		const problem = 'Sous cannot write the Picnic session key (EEXIST). Check SECRETS_DIR on the server.';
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
		expect(await review()).toMatchObject({ proposalProblem: null, blockedUntil: null, takesAddress: false, canFill: false });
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
		const cannotFill = 'Sous cannot fill a basket at Picnic yet';
		const off = await storeWith(LIST);
		for (const [attempt, message] of [
			[
				() => matchProduct(store, sources, alice, 'picnic', 'melk', 'x'),
				'Picnic has no product addresses. Search for the product instead.'
			],
			[() => fillBasket(store, 'picnic', [{ ...melk, productId: 's1', packCount: 1 }]), cannotFill],
			[() => confirmFill(store, sources, alice, 'picnic', [melk]), cannotFill],
			[() => searchProducts(off, sources, 'picnic', 'melk', 'melk'), 'Picnic is off. Turn it on in Settings.']
		] as const) {
			expect(await failure(attempt())).toMatchObject({ status: 409, message });
		}
		expect(store.dataExists('.shopping-in-basket')).toBe(false);
		expect(requests).toEqual([]);
	});
});

describe('a block', () => {
	it('stops each request to Picnic for one hour, and keeps the known matches and results', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T14:00:00Z') });
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { store, picnic, signIn, next, requests, products, review, search, sources } = await setup({ files: LIST });
		products.push(MILK);
		await signIn();
		await search('melk', 'melk');
		next.error = new PicnicError('blocked');
		expect(await failure(search('milk', 'milk'))).toMatchObject({ status: 503, message: BLOCKED });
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
