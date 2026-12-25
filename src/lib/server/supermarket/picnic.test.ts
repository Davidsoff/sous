import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import nodePath from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { storeWith } from '../../../routes/test-route';
import { failure, git } from '../test-helpers';
import { connectPicnic, confirmPicnicCode, disconnectPicnic, openPicnicConnection, picnicStatus, type PicnicConnection } from '.';
import { PicnicError } from './picnic-client';
import { CODE, EMAIL, fakePicnic, PASSWORD, testSecrets } from './test-picnic';

const ON = { 'config/sous.toml': 'supermarkets = ["picnic"]\n' };
const CONNECTED = { state: 'connected', problem: null };
const CODE_SENT = { state: 'code-sent', problem: null };
const DISCONNECTED = { state: 'disconnected', problem: null };

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

async function setup(fake = fakePicnic()) {
	const store = await storeWith(ON);
	const secrets = testSecrets();
	const file = nodePath.join(secrets.dir, 'picnic.enc');
	const start = (changes: Partial<typeof secrets> = {}) => openPicnicConnection({ ...secrets, ...changes }, fake.open);
	const picnic = await start();
	const signIn = async (connection: PicnicConnection = picnic) => {
		await connectPicnic(store, connection, EMAIL, PASSWORD);
		await confirmPicnicCode(store, connection, CODE);
	};
	return { ...fake, store, secrets, file, start, picnic, signIn };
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
		const { store, picnic, requests } = await setup(fakePicnic({ needsCode: false }));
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
		const { store, picnic, requests } = await setup(fakePicnic({ needsCode: false }));
		const results = await Promise.allSettled([
			connectPicnic(store, picnic, EMAIL, PASSWORD),
			connectPicnic(store, picnic, EMAIL, PASSWORD)
		]);
		expect(results).toMatchObject([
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
		expect(picnicStatus(picnic)).toEqual(DISCONNECTED);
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
		const { store, picnic, secrets, file, signIn, opened } = await setup();
		await signIn();
		const first = readFileSync(file);
		await opened.at(0)?.onSessionKey('KEY-1');
		const files = [first, readFileSync(file)].map((content) => content.toString('latin1'));
		expect(files[0]).not.toBe(files[1]);
		await store.flush();
		const history = git(store.root, 'log', '-p', '--all');
		const status = JSON.stringify(picnicStatus(picnic));
		for (const text of [...files, history, status, JSON.stringify(picnic)])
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
		expect(picnicStatus(different)).toEqual({ state: 'disconnected', problem });
		expect(picnicStatus(await start())).toEqual(CONNECTED);

		const content = readFileSync(file);
		const changed = Buffer.from(content);
		changed.writeUInt8(changed.readUInt8(changed.length - 1) ^ 1, changed.length - 1);
		for (const damaged of [changed, Buffer.alloc(0)]) {
			writeFileSync(file, damaged);
			expect(picnicStatus(await start())).toEqual({ state: 'disconnected', problem });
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
		expect(picnicStatus(picnic)).toEqual({ state: 'connected', problem });
		expect(error.mock.calls).toEqual([[problem]]);

		expect(await failure(disconnectPicnic(picnic))).toMatchObject({ status: 500, message: problem });
		expect(picnicStatus(picnic)).toMatchObject({ state: 'connected' });
		expect(requests).not.toContain('sign out with no key');

		const unreadable = await start();
		expect(picnicStatus(unreadable)).toEqual({
			state: 'disconnected',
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
			expect(picnicStatus(picnic)).toEqual({ state: 'unavailable', problem });
			expect(await failure(connectPicnic(store, picnic, EMAIL, PASSWORD))).toMatchObject({ status: 409, message: problem });
		}
		expect(requests).toEqual([]);
	});
});
