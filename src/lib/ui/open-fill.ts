import type { BasketLink, NeededItem, ReviewedItem, SupermarketId } from '../cooklang/supermarket';

// A fill with web links that waits for the answer of the user. The browser keeps it, because a phone can close the page.
export interface OpenFill {
	links: BasketLink[];
	// The numbers of the parts that the user opened. The first part is 1.
	opened: number[];
	// The selected items, with the amounts that the user saw.
	items: NeededItem[];
}

function storageKey(supermarket: SupermarketId): string {
	return `sous:open-fill:${supermarket}`;
}

export function openFill(links: BasketLink[], reviewed: ReviewedItem[]): OpenFill {
	const items = reviewed
		.filter((item) => item.productId !== null)
		.map(({ key, quantities, optionalQuantities }) => ({ key, quantities, optionalQuantities }));
	return { links, opened: [], items };
}

// The part that the user opens next, or null when the user opened each part.
export function nextPart({ links, opened }: Pick<OpenFill, 'links' | 'opened'>): number | null {
	const index = links.findIndex((_, each) => !opened.includes(each + 1));
	return index === -1 ? null : index + 1;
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

// Null for a value that a different version of Sous wrote.
function storedFill(storage: Storage, supermarket: SupermarketId): OpenFill | null {
	const { links, opened, items } = JSON.parse(storage.getItem(storageKey(supermarket)) ?? '{}') as Partial<OpenFill>;
	return Array.isArray(links) && Array.isArray(opened) && Array.isArray(items) ? { links, opened, items } : null;
}

export function readFill(storage: () => Storage, supermarket: SupermarketId): OpenFill | null {
	try {
		return storedFill(storage(), supermarket);
	} catch {
		return null;
	}
}

export function forgetFill(storage: () => Storage, supermarket: SupermarketId): void {
	try {
		storage().removeItem(storageKey(supermarket));
	} catch {
		// Without storage, Sous kept nothing.
	}
}
