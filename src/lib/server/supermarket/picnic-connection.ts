import { randomBytes } from 'node:crypto';
import nodePath from 'node:path';
import type { PicnicStatus } from '../../cooklang/supermarket';
import type { SecretsConfig } from '../config';
import { errorMessage } from '../errors';
import { Mutex } from '../mutex';
import { SecretFile } from '../secret-file';
import { StoreError } from '../store';
import { PicnicError, type OpenPicnic, type PicnicClient } from './picnic-client';
import { PicnicResults } from './picnic-results';

const FILE_NAME = 'picnic.enc';
const CODE_WAIT_MS = 10 * 60_000;
// Each request during a block can make the block longer.
const BLOCK_MS = 60 * 60_000;
const NOT_CONNECTED = 'Picnic is not connected. Connect it on the Settings page.';
const NO_KEY = 'Sous has no encryption key for the Picnic session key. Set SECRETS_KEY_FILE on the server.';
const NO_FOLDER = 'Sous has no folder for the Picnic session key. Set SECRETS_DIR on the server.';
const UNREADABLE =
	'Sous cannot read the saved Picnic connection. The encryption key is different, or the file is damaged. Connect Picnic again, or put the old key back.';

// One account at Picnic, from the start of its sign-in.
interface Session {
	client: PicnicClient;
	key: string | null;
}

// The content of the encrypted file.
interface Saved {
	deviceId: string;
	sessionKey: string | null;
	// In milliseconds, as Date.now(). Sous sends nothing to Picnic before this time.
	blockedUntil: number;
}

// The code of an error of the file system, for example EACCES. An error of the decryption has no errno.
function fileErrorCode(error: unknown): string | null {
	const { errno, code } = error as NodeJS.ErrnoException;
	return errno === undefined ? null : String(code);
}

// The one Picnic account of the household. The session key and the device id never leave this class, except to Picnic.
export class PicnicConnection {
	readonly #file: SecretFile | null;
	// The operator setting that is missing if there is no file.
	readonly #missing: string;
	readonly #open: OpenPicnic;
	// One sign-in, sign-out or request at a time.
	readonly #lock = new Mutex();
	readonly #writes = new Mutex();
	// Picnic refused a device id that more than one installation used.
	// eslint-disable-next-line unicorn/prefer-uint8array-hex -- Node 22 has no Uint8Array.toHex.
	#deviceId = randomBytes(8).toString('hex').toUpperCase();
	#connected: Session | null = null;
	#waiting: Session | null = null;
	#timer: NodeJS.Timeout | undefined;
	#problem: string | null = null;
	#blockedUntil = 0;
	// False while the file has a connection that Sous cannot read. Only a new sign-in replaces that file.
	#isFileRead = true;
	readonly results = new PicnicResults();
	// One fill at a time. A fill has more than one request, so other requests can run between them.
	readonly fills = new Mutex();

	constructor({ key, dir }: SecretsConfig, open: OpenPicnic) {
		this.#open = open;
		this.#file = key && dir !== null ? new SecretFile(nodePath.join(dir, FILE_NAME), key) : null;
		this.#missing = key ? NO_FOLDER : NO_KEY;
	}

	#requireFile(): SecretFile {
		if (!this.#file) throw new StoreError(this.#missing, 409);
		return this.#file;
	}

	#use(text: string | null): void {
		if (text === null) return;
		const saved = JSON.parse(text) as Saved;
		this.#deviceId = saved.deviceId;
		this.#blockedUntil = saved.blockedUntil;
		if (saved.sessionKey !== null) this.#connected = this.#session(saved.sessionKey);
	}

	#session(sessionKey: string | null): Session {
		const onSessionKey = async (key: string) => {
			session.key = key;
			if (session === this.#connected) await this.#trySave();
		};
		const session: Session = { key: sessionKey, client: this.#open({ deviceId: this.#deviceId, sessionKey, onSessionKey }) };
		return session;
	}

	// Each request to Picnic goes through this method, so that Sous sends nothing during a block.
	async #send<T>(request: () => Promise<T>): Promise<T> {
		const wait = this.#blockedUntil - Date.now();
		if (wait > 0) {
			throw new PicnicError('blocked', `Picnic blocks Sous at the moment. Try again in ${String(Math.ceil(wait / 60_000))} min.`);
		}
		try {
			return await request();
		} catch (error) {
			if (error instanceof PicnicError && error.reason === 'blocked') {
				this.#blockedUntil = Date.now() + BLOCK_MS;
				if (this.#isFileRead) await this.#trySave();
			}
			throw error;
		}
	}

	// Picnic refused the session key, so the account is not connected, also if Sous cannot change the file.
	async #forgetKey(message: string): Promise<void> {
		this.#connected = null;
		await this.#trySave();
		this.#problem = message;
	}

	#stopWaiting(): void {
		clearTimeout(this.#timer);
		this.#waiting = null;
	}

	async #keep(session: Session): Promise<void> {
		this.#stopWaiting();
		this.#connected = session;
		try {
			await this.#save();
		} catch (error) {
			this.#connected = null;
			throw error;
		}
	}

	// The request to Picnic was successful, so a problem with the file must not make it fail.
	async #trySave(): Promise<void> {
		try {
			await this.#save();
		} catch (error) {
			this.#problem = errorMessage(error);
			console.error(this.#problem);
		}
	}

	#save(): Promise<void> {
		const file = this.#requireFile();
		return this.#writes.run(async () => {
			const saved: Saved = { deviceId: this.#deviceId, sessionKey: this.#connected?.key ?? null, blockedUntil: this.#blockedUntil };
			try {
				await file.write(JSON.stringify(saved));
			} catch (error) {
				throw new StoreError(
					`Sous cannot save the Picnic connection (${String(fileErrorCode(error))}). Check SECRETS_DIR on the server.`,
					500
				);
			}
			this.#problem = null;
			this.#isFileRead = true;
		});
	}

	#state(): Pick<PicnicStatus, 'state' | 'problem'> {
		if (!this.#file) return { state: 'unavailable', problem: this.#missing };
		if (this.#connected) return { state: 'connected', problem: this.#problem };
		if (this.#waiting) return { state: 'code-sent', problem: null };
		return { state: 'disconnected', problem: this.#problem };
	}

	async load(): Promise<void> {
		if (!this.#file) return;
		try {
			this.#use(await this.#file.read());
		} catch (error) {
			const code = fileErrorCode(error);
			this.#isFileRead = false;
			this.#problem =
				code === null ? UNREADABLE : `Sous cannot read the saved Picnic connection (${code}). Check SECRETS_DIR on the server.`;
		}
	}

	status(): PicnicStatus {
		const until = new Date(this.#blockedUntil);
		return { ...this.#state(), blockedUntil: Date.now() < this.#blockedUntil ? until.toISOString() : null };
	}

	// Says why no operation can use the account, or null when it is connected.
	connectionProblem(): string | null {
		return this.#connected ? null : (this.#state().problem ?? NOT_CONNECTED);
	}

	// For each operation that uses the account. If Picnic refuses the session key, Sous deletes it.
	request<T>(operation: (client: PicnicClient) => Promise<T>): Promise<T> {
		return this.#lock.run(async () => {
			const session = this.#connected;
			if (!session) throw new StoreError(this.#state().problem ?? NOT_CONNECTED, 409);
			try {
				return await this.#send(() => operation(session.client));
			} catch (error) {
				if (error instanceof PicnicError && error.reason === 'session-refused') await this.#forgetKey(error.message);
				throw error;
			}
		});
	}

	connect(email: string, password: string): Promise<void> {
		return this.#lock.run(async () => {
			this.#requireFile();
			if (this.#connected) throw new StoreError('Picnic is already connected. Disconnect it first.', 409);
			this.#stopWaiting();
			const session = this.#session(null);
			const { needsCode } = await this.#send(() => session.client.signIn(email, password));
			if (!needsCode) {
				await this.#keep(session);
				return;
			}
			await this.#send(() => session.client.sendCode());
			this.#waiting = session;
			this.#timer = setTimeout(() => {
				this.#stopWaiting();
			}, CODE_WAIT_MS).unref();
		});
	}

	confirmCode(code: string): Promise<void> {
		return this.#lock.run(async () => {
			const session = this.#waiting;
			if (!session) {
				throw new StoreError(
					'No Picnic sign-in waits for a code. A sign-in stops after 10 minutes. Start again with the email address and the password.',
					409
				);
			}
			await this.#send(() => session.client.confirmCode(code));
			await this.#keep(session);
		});
	}

	// Also stops a sign-in that waits for a code.
	disconnect(): Promise<void> {
		return this.#lock.run(async () => {
			this.#stopWaiting();
			const session = this.#connected;
			if (!session) return;
			this.#connected = null;
			try {
				await this.#save();
			} catch (error) {
				// The key is still in the file, so Picnic is still connected.
				this.#connected = session;
				throw error;
			}
			try {
				await this.#send(() => session.client.signOut());
			} catch (error) {
				console.warn(`Sous deleted the Picnic session key, but it could not sign out at Picnic: ${errorMessage(error)}`);
			}
		});
	}
}

export async function openPicnicConnection(secrets: SecretsConfig, open: OpenPicnic): Promise<PicnicConnection> {
	const connection = new PicnicConnection(secrets, open);
	await connection.load();
	return connection;
}
