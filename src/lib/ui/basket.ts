import { calculatePackCount, MIN_PACK_COUNT } from '../cooklang/pack-count';
import {
	neededAmounts,
	type BasketReview,
	type DirectFill,
	type Product,
	type ReviewedItem,
	type ReviewItem,
	type SupermarketId
} from '../cooklang/supermarket';
import { clockTime } from './history';

export function basketUrl(id: SupermarketId): string {
	return `/shopping/basket/${id}`;
}

const EUROS = new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' });

// The pack size and the price, for example "1 kg · €0.99".
export function productDetails({ packSize, price }: Product): string {
	return [packSize, price === undefined ? null : EUROS.format(price)].filter(Boolean).join(' · ');
}

export function blockText(supermarket: string, until: string): string {
	return `${supermarket} blocks Sous at the moment. Sous sends nothing to ${supermarket} until ${clockTime(until)}.`;
}

// The reasons why Sous cannot propose products now. Empty if it can.
export function proposalProblems({ supermarket, proposalProblem, blockedUntil, takesAddress }: Omit<BasketReview, 'items'>): string[] {
	const problems: string[] = [];
	if (proposalProblem !== null) problems.push(proposalProblem);
	if (blockedUntil !== null) problems.push(blockText(supermarket.name, blockedUntil));
	if (takesAddress && problems.length > 0) problems.push('You can paste the address of each product instead.');
	return problems;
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

export function damagedFillNotice(supermarket: string): { title: string; messages: string[] } {
	return {
		title: `Sous lost the last fill at ${supermarket}`,
		messages: [
			`This browser has a fill that Sous cannot read. The products can be in your basket. Check the basket at ${supermarket} before you fill it again.`
		]
	};
}

export function countProducts(count: number): string {
	return `${String(count)} ${count === 1 ? 'product' : 'products'}`;
}

// `items` has the items that the user selected for the fill.
export function directFillProblems({ addedCount, problems, notSentCount }: DirectFill, items: ReviewItem[]): string[] {
	const messages = problems.map(({ productId, reason }) => {
		const sharing = items.filter((item) => item.product?.id === productId);
		const names = sharing.map((item) => item.name).join(', ');
		const product = sharing[0]?.product?.name ?? productId;
		return names ? `${product} (for ${names}): ${reason}` : `${product}: ${reason}`;
	});
	if (notSentCount > 0) messages.push(`Sous stopped, and did not send ${countProducts(notSentCount)}.`);
	return [...messages, `Sous put ${countProducts(addedCount)} in the basket.`];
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
export function packsByItem(selected: ReviewItem[], userCounts: ReadonlyMap<string, number>): Map<string, ProductPacks> {
	const byProduct = new Map<string, { packSize: string | null; sharing: ReviewItem[] }>();
	for (const item of selected) {
		if (!item.product) continue;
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
