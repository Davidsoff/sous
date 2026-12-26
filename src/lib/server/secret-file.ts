import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import nodePath from 'node:path';
import { ConfigError } from './config';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

// The path without links. The last parts of the path can be missing.
function realPath(path: string): string {
	return existsSync(path) ? realpathSync(path) : nodePath.join(realPath(nodePath.dirname(path)), nodePath.basename(path));
}

export function requireOutside(secretsDirectory: string, workingCopy: string): void {
	const relative = nodePath.relative(realPath(nodePath.resolve(workingCopy)), realPath(nodePath.resolve(secretsDirectory)));
	const isOutside = relative === '..' || relative.startsWith(`..${nodePath.sep}`);
	if (isOutside) return;
	throw new ConfigError(`SECRETS_DIR must be outside the working copy in RECIPES_DIR, but ${secretsDirectory} is inside ${workingCopy}`);
}

// An encrypted file (ADR 0012): the IV, the authentication tag and the encrypted text.
export class SecretFile {
	readonly #path: string;
	readonly #key: Buffer;

	constructor(path: string, key: Buffer) {
		this.#path = path;
		this.#key = key;
	}

	// Throws the error of Node.js if Sous cannot read the file, or if the key does not fit.
	async read(): Promise<string | null> {
		let content: Buffer;
		try {
			content = await readFile(this.#path);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
			throw error;
		}
		const decipher = createDecipheriv(ALGORITHM, this.#key, content.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES });
		decipher.setAuthTag(content.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
		return decipher.update(content.subarray(IV_BYTES + TAG_BYTES), undefined, 'utf8') + decipher.final('utf8');
	}

	// Replaces the file in one step, so that a crash leaves the old file or the new one.
	async write(text: string): Promise<void> {
		const iv = randomBytes(IV_BYTES);
		const cipher = createCipheriv(ALGORITHM, this.#key, iv, { authTagLength: TAG_BYTES });
		const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
		await mkdir(nodePath.dirname(this.#path), { recursive: true, mode: 0o700 });
		const temporary = `${this.#path}.tmp`;
		await writeFile(temporary, Buffer.concat([iv, cipher.getAuthTag(), encrypted]), { mode: 0o600 });
		await rename(temporary, this.#path);
	}
}
