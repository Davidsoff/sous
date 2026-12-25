import type { BasketLink, FilledItem, ReviewedItem, SupermarketId } from '../cooklang/supermarket';

// A fill with web links that waits for the answer of the user. The browser keeps it, because a phone can close the page.
export interface OpenFill {
	links: BasketLink[];
	// The numbers of the parts that the user opened. The first part is 1.
	opened: number[];
	// The selected items, with the amounts that the user saw.
	items: (FilledItem & { productId: string })[];
}

function storageKey(supermarket: SupermarketId): string {
	return `sous:open-fill:${supermarket}`;
}

export function openFill(links: BasketLink[], reviewed: ReviewedItem[]): OpenFill {
	const items = reviewed.flatMap(({ key, quantities, optionalQuantities, productId }) =>
		productId === null ? [] : { key, quantities, optionalQuantities, productId }
	);
	return { links, opened: [], items };
}

// The part that the user opens next, or null when the user opened each part.
export function nextPart({ links, opened }: Pick<OpenFill, 'links' | 'opened'>): number | null {
	const index = links.findIndex((_, each) => !opened.includes(each + 1));
	return index === -1 ? null : index + 1;
}

// The items whose products are in the parts that the user opened.
export function openedItems({ links, opened, items }: OpenFill): FilledItem[] {
	const inOpened = new Set(links.filter((_, index) => opened.includes(index + 1)).flatMap((link) => link.productIds));
	return items
		.filter((item) => inOpened.has(item.productId))
		.map(({ key, quantities, optionalQuantities }) => ({ key, quantities, optionalQuantities }));
}

// For example "part 1" or "parts 1 and 2".
export function openedParts({ opened }: Pick<OpenFill, 'opened'>): string {
	const parts = [...new Set(opened)].toSorted((a, b) => a - b).map(String);
	const list = new Intl.ListFormat('en');
	return `${parts.length === 1 ? 'part' : 'parts'} ${list.format(parts)}`;
}

// Storage can throw (private windows, blocked site data). The question then stays only until the page closes.
export function didKeepFill(storage: () => Storage, supermarket: SupermarketId, fill: OpenFill): boolean {
	try {
		storage().setItem(storageKey(supermarket), JSON.stringify(fill));
		return true;
	} catch {
		return false;
	}
}

export function forgetFill(storage: () => Storage, supermarket: SupermarketId): void {
	try {
		storage().removeItem(storageKey(supermarket));
	} catch {
		// Without storage, Sous kept nothing.
	}
}

// A different version of Sous can have written a different value.
function isOpenFill(value: unknown): value is OpenFill {
	const { links, opened, items } = (value ?? {}) as Partial<OpenFill>;
	return Array.isArray(links) && links.every((link) => Array.isArray(link.productIds)) && Array.isArray(opened) && Array.isArray(items);
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

interface KeptFill {
	fill: OpenFill | null;
	// The browser kept a fill that Sous cannot read. The products can be in the basket, so tell the user.
	isDamaged: boolean;
}

// Also forgets a fill that it cannot read, so that the user gets the message one time.
export function readFill(storage: () => Storage, supermarket: SupermarketId): KeptFill {
	let text: string | null;
	try {
		text = storage().getItem(storageKey(supermarket));
	} catch {
		return { fill: null, isDamaged: false };
	}
	if (text === null) return { fill: null, isDamaged: false };
	const fill = parseJson(text);
	if (isOpenFill(fill)) return { fill, isDamaged: false };
	forgetFill(storage, supermarket);
	return { fill: null, isDamaged: true };
}
