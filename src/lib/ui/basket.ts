import { calculatePackCount, MIN_PACK_COUNT } from '../cooklang/pack-count';
import { neededAmounts, type ReviewedItem, type ReviewItem, type SupermarketId } from '../cooklang/supermarket';

export function basketUrl(id: SupermarketId): string {
	return `/shopping/basket/${id}`;
}

export function fillProblem(isOnline: boolean): string | null {
	return isOnline ? null : 'You’re offline. Reconnect to fill a basket.';
}

export function reviewProblem(isOnline: boolean, selected: ReviewItem[]): string | null {
	if (!isOnline) return fillProblem(isOnline);
	if (selected.length === 0) return 'Select at least one item.';
	const withoutProduct = selected.filter((item) => item.product === null).length;
	if (withoutProduct === 0) return null;
	return withoutProduct === 1
		? 'Choose a product for 1 item, or deselect it.'
		: `Choose a product for ${String(withoutProduct)} items, or deselect them.`;
}

// The packs of one product. The selected items with the same product share them.
export interface ProductPacks {
	id: string;
	productId: string;
	count: number;
	// Sous could not calculate the count, and the user did not change it.
	needsCheck: boolean;
	// The names of the items, in the order of the review.
	items: string[];
}

// The same product for the same items and amounts has the same id, so a count of the user never applies to a different need.
function packsId(productId: string, items: ReviewItem[]): string {
	return JSON.stringify([productId, ...items.map((item) => [item.key, neededAmounts(item)])]);
}

// `userCounts` has the counts that the user changed, under `ProductPacks.id`. The result has each selected item with a product.
export function packsByItem(
	items: ReviewItem[],
	deselected: ReadonlySet<string>,
	userCounts: ReadonlyMap<string, number>
): Map<string, ProductPacks> {
	const byProduct = new Map<string, { packSize: string | null; sharing: ReviewItem[] }>();
	for (const item of items) {
		if (!item.product || deselected.has(item.key)) continue;
		const { id, packSize } = item.product;
		const before = byProduct.get(id);
		// The match of one item can miss the pack size that the match of another item has.
		byProduct.set(id, { packSize: before?.packSize ?? packSize, sharing: [...(before?.sharing ?? []), item] });
	}
	const packs = new Map<string, ProductPacks>();
	for (const [productId, { packSize, sharing }] of byProduct) {
		const id = packsId(productId, sharing);
		const count = userCounts.get(id) ?? calculatePackCount(packSize, sharing);
		const names = sharing.map((item) => item.name);
		const shared = { id, productId, count: count ?? MIN_PACK_COUNT, needsCheck: count === null, items: names };
		for (const { key } of sharing) packs.set(key, shared);
	}
	return packs;
}

export function reviewedItems(items: ReviewItem[], packs: ReadonlyMap<string, ProductPacks>): ReviewedItem[] {
	return items.map((item) => {
		const { productId = null, count = MIN_PACK_COUNT } = packs.get(item.key) ?? {};
		return { key: item.key, ...neededAmounts(item), productId, packCount: count };
	});
}
