import { MIN_PACK_COUNT } from '../cooklang/pack-count';
import { neededAmounts, type Product, type ReviewedItem, type ReviewItem, type SupermarketId } from '../cooklang/supermarket';

export function basketUrl(id: SupermarketId): string {
	return `/shopping/basket/${id}`;
}

const EUROS = new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' });

// The pack size and the price, for example "1 kg · €0.99".
export function productDetails({ packSize, price }: Product): string {
	return [packSize, price === undefined ? null : EUROS.format(price)].filter(Boolean).join(' · ');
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

// `packCounts` has the counts that the user changed. Each other item has one pack.
export function packCountOf(item: ReviewItem, packCounts: ReadonlyMap<string, number>): number {
	return packCounts.get(item.key) ?? MIN_PACK_COUNT;
}

export function reviewedItems(
	items: ReviewItem[],
	deselected: ReadonlySet<string>,
	packCounts: ReadonlyMap<string, number>
): ReviewedItem[] {
	return items.map((item) => {
		const product = deselected.has(item.key) ? null : item.product;
		return { key: item.key, ...neededAmounts(item), productId: product?.id ?? null, packCount: packCountOf(item, packCounts) };
	});
}
