import type { ShoppingItem } from '../../cooklang/shopping-view';
import { neededAmounts, type NeededAmounts, type ReviewedItem } from '../../cooklang/supermarket';
import { InputError } from '../input';
import { StoreError } from '../store';
import type { ProductPacks } from './adapter';

function amountsByKey(items: ({ key: string } & NeededAmounts)[]): string {
	return items
		.map(({ key, quantities, optionalQuantities }) => JSON.stringify([key, quantities, optionalQuantities]))
		.toSorted((a, b) => a.localeCompare(b))
		.join('\n');
}

// Also refuses a new item, because the user did not see it in the review.
export function requireSameList(reviewed: ReviewedItem[], toBuy: ShoppingItem[]): void {
	if (amountsByKey(reviewed) === amountsByKey(toBuy.map((item) => ({ key: item.key, ...neededAmounts(item) })))) return;
	throw new StoreError('The shopping list changed after this review. Check the items again.', 409);
}

// The items with the same product share its pack count, so it goes into the basket one time.
export function productsToFill(reviewed: ReviewedItem[]): ProductPacks[] {
	const packs = new Map<string, number>();
	for (const { productId, packCount } of reviewed) {
		if (productId === null) continue;
		if ((packs.get(productId) ?? packCount) !== packCount) {
			throw new InputError('Items with the same product must have the same "packCount"');
		}
		packs.set(productId, packCount);
	}
	if (packs.size === 0) throw new InputError('Select at least one item');
	return Array.from(packs, ([productId, packCount]) => ({ productId, packCount }));
}
