import PicnicApi from 'picnic-api';
import type { Product } from '../../cooklang/supermarket';
import { StoreError } from '../store';

// The only file that imports picnic-api. Each request to Picnic is one method of PicnicClient.
export interface PicnicClient {
	signIn(email: string, password: string): Promise<{ needsCode: boolean }>;
	// Picnic sends the code to the phone of the account by SMS.
	sendCode(): Promise<void>;
	confirmCode(code: string): Promise<void>;
	signOut(): Promise<void>;
	// The products that Picnic can deliver, in its order.
	search(words: string): Promise<Product[]>;
	// Adds to the packs that are already in the basket.
	addToBasket(productId: string, packCount: number): Promise<void>;
}

export interface PicnicClientOptions {
	deviceId: string;
	sessionKey: string | null;
	// Called for each answer of Picnic that has a session key, before the request gives its result.
	onSessionKey: (key: string) => Promise<void>;
}

export type OpenPicnic = (options: PicnicClientOptions) => PicnicClient;

const SESSION_KEY_HEADER = 'x-picnic-auth';

const CHECK_BASKET = 'Check the basket at Picnic before you fill it again.';

// These texts are of Sous only. A message of Picnic or of the package can repeat what Sous sent.
const PROBLEMS = {
	'wrong-password': [400, 'Picnic does not accept this email address and password. Correct them and try again.'],
	'wrong-code': [400, 'Picnic does not accept this code. Check the text message and try again.'],
	blocked: [503, 'Picnic blocks Sous at the moment. Try again in one hour.'],
	'session-refused': [409, 'Picnic refused the session key, so Sous deleted it. Connect Picnic again on the Settings page.'],
	'product-refused': [502, 'Picnic refused this product. Choose a different product.'],
	'not-in-basket': [502, `Picnic answered, but the product is not in its basket. ${CHECK_BASKET}`],
	'add-unknown': [502, `Sous got no usable answer from Picnic, so this product can be in the basket. ${CHECK_BASKET}`],
	refused: [502, 'Picnic refused the request. Try again later.'],
	'no-answer': [502, 'Sous got no usable answer from Picnic. Try again later.']
} as const;

const REASONS: ReadonlyMap<string | null, keyof typeof PROBLEMS> = new Map([
	['AUTH_INVALID_CRED', 'wrong-password'],
	['OTP_NOT_VALID', 'wrong-code']
]);

export class PicnicError extends StoreError {
	constructor(
		readonly reason: keyof typeof PROBLEMS,
		text?: string
	) {
		const [status, message] = PROBLEMS[reason];
		super(text ?? message, status);
		this.name = 'PicnicError';
	}
}

type Reason = PicnicError['reason'];
type ApiError = InstanceType<typeof PicnicApi.PicnicApiError>;
type SearchSection = PicnicApi.Types.catalog.SearchSection;

function signInReason({ code }: ApiError): Reason {
	return REASONS.get(code) ?? 'refused';
}

// For a request that needs only the session key.
function sessionReason({ status }: ApiError): Reason {
	return status === 401 ? 'session-refused' : 'refused';
}

// Picnic can have added the product before an error 5xx. An error 429 says that Sous sends too many requests.
function addReason({ status }: ApiError): Reason {
	if (status === 401) return 'session-refused';
	if (status === 429) return 'blocked';
	return status >= 500 ? 'add-unknown' : 'product-refused';
}

// The original error is not the cause of the new one, so no log shows its text.
async function send<T>(request: Promise<T>, reasonFor = signInReason, noAnswer: Reason = 'no-answer'): Promise<T> {
	try {
		return await request;
	} catch (error) {
		if (!PicnicApi.isPicnicApiError(error)) throw new PicnicError(noAnswer);
		throw new PicnicError(error.blocked ? 'blocked' : reasonFor(error));
	}
}

type Tile = SearchSection['products'][number];

// The brand and the mark "Bio" go in the name, as in the names of Albert Heijn. The ranking reads only the name.
function productName({ brand, namePrefix, name }: Tile): string {
	const isBrandInName = brand !== null && name.toLowerCase().includes(brand.toLowerCase());
	return [isBrandInName ? null : brand, namePrefix, name].filter(Boolean).join(' ');
}

function productFrom(tile: Tile): Product {
	// A note can follow the pack size: "9 rollen, In prijs verlaagd".
	const [packSize] = tile.unitQuantity.split(', ', 1);
	const product: Product = { id: tile.id, name: productName(tile), packSize: packSize || null };
	// The price is in cents. The package gives 0 for an unknown price.
	return tile.displayPrice > 0 ? { ...product, price: tile.displayPrice / 100 } : product;
}

// The same product can be in more than one section.
function productsIn(sections: SearchSection[]): Product[] {
	const products = new Map<string, Product>();
	const tiles = sections.flatMap((section) => section.products);
	for (const tile of tiles) {
		if (!tile.isUnavailable) products.set(tile.id, productFrom(tile));
	}
	return products.values().toArray();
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
	const { auth, catalog, cart } = new KeyKeepingApi(options);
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
		},
		async search(words) {
			const { products } = await send(catalog.getSearchResults(words), sessionReason);
			return productsIn(products?.sections ?? []);
		},
		async addToBasket(productId, packCount) {
			const { items } = await send(cart.addProductToCart(productId, packCount), addReason, 'add-unknown');
			if (items.every((item) => item.productId !== productId)) throw new PicnicError('not-in-basket');
		}
	};
};
