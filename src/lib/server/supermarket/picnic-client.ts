import PicnicApi from 'picnic-api';
import { StoreError } from '../store';

// The only file that imports picnic-api. Each request to Picnic is one method of PicnicClient.
export interface PicnicClient {
	signIn(email: string, password: string): Promise<{ needsCode: boolean }>;
	// Picnic sends the code to the phone of the account by SMS.
	sendCode(): Promise<void>;
	confirmCode(code: string): Promise<void>;
	signOut(): Promise<void>;
}

export interface PicnicClientOptions {
	deviceId: string;
	sessionKey: string | null;
	// Called for each answer of Picnic that has a session key, before the request gives its result.
	onSessionKey: (key: string) => Promise<void>;
}

export type OpenPicnic = (options: PicnicClientOptions) => PicnicClient;

const SESSION_KEY_HEADER = 'x-picnic-auth';

// These texts are of Sous only. A message of Picnic or of the package can repeat what Sous sent.
const PROBLEMS = {
	'wrong-password': [400, 'Picnic does not accept this email address and password. Correct them and try again.'],
	'wrong-code': [400, 'Picnic does not accept this code. Check the text message and try again.'],
	blocked: [503, 'Picnic blocks Sous at the moment. Try again in one hour.'],
	refused: [502, 'Picnic refused the request. Try again later.'],
	'no-answer': [502, 'Sous got no usable answer from Picnic. Try again later.']
} as const;

const REASONS: ReadonlyMap<string | null, keyof typeof PROBLEMS> = new Map([
	['AUTH_INVALID_CRED', 'wrong-password'],
	['OTP_NOT_VALID', 'wrong-code']
]);

export class PicnicError extends StoreError {
	constructor(readonly reason: keyof typeof PROBLEMS) {
		const [status, message] = PROBLEMS[reason];
		super(message, status);
		this.name = 'PicnicError';
	}
}

function reasonOf(error: unknown): keyof typeof PROBLEMS {
	if (!PicnicApi.isPicnicApiError(error)) return 'no-answer';
	return error.blocked ? 'blocked' : (REASONS.get(error.code) ?? 'refused');
}

// The original error is not the cause of the new one, so no log shows its text.
async function send<T>(request: Promise<T>): Promise<T> {
	try {
		return await request;
	} catch (error) {
		throw new PicnicError(reasonOf(error));
	}
}

// The package reads a new session key only at sign-in. This class reads it from each answer that is not an error.
// The package gives no headers of an error.
class KeyKeepingApi extends PicnicApi {
	readonly #onSessionKey: PicnicClientOptions['onSessionKey'];

	constructor({ deviceId, sessionKey, onSessionKey }: PicnicClientOptions) {
		super({ countryCode: 'NL', deviceId, ...(sessionKey !== null && { authKey: sessionKey }) });
		this.#onSessionKey = onSessionKey;
	}

	override async sendRequestWithHeaders<Sent, Received>(
		...request: Parameters<typeof PicnicApi.prototype.sendRequestWithHeaders<Sent, Received>>
	): Promise<{ data: Received; headers: Headers }> {
		const response = await super.sendRequestWithHeaders<Sent, Received>(...request);
		const key = response.headers.get(SESSION_KEY_HEADER);
		if (key !== null && key !== this.authKey) {
			this.authKey = key;
			await this.#onSessionKey(key);
		}
		return response;
	}
}

export const openPicnic: OpenPicnic = (options) => {
	const { auth } = new KeyKeepingApi(options);
	return {
		async signIn(email, password) {
			const { secondFactorAuthenticationRequired } = await send(auth.login(email, password));
			return { needsCode: secondFactorAuthenticationRequired };
		},
		async sendCode() {
			await send(auth.generate2FACode('SMS'));
		},
		async confirmCode(code) {
			await send(auth.verify2FACode(code));
		},
		async signOut() {
			await send(auth.logout());
		}
	};
};
