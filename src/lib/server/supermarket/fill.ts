import type { ShoppingItem } from '../../cooklang/shopping-view';
import { neededAmounts, type DirectFill, type NeededAmounts, type ProductProblem, type ReviewedItem } from '../../cooklang/supermarket';
import { errorMessage } from '../errors';
import { InputError } from '../input';
import { StoreError } from '../store';
import type { ProductToFill } from './adapter';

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
export function productsToFill(reviewed: ReviewedItem[]): ProductToFill[] {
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

interface DirectFillSteps {
	add: (packs: ProductToFill) => Promise<string | null>;
	// Runs after each product that is in the basket, so a crash loses the state of one product at most.
	save: (packs: ProductToFill) => Promise<void>;
}

async function addAndSave(packs: ProductToFill, { add, save }: DirectFillSteps): Promise<string | null> {
	const reason = await add(packs);
	if (reason === null) await save(packs);
	return reason;
}

async function fillOne(packs: ProductToFill, steps: DirectFillSteps): Promise<{ reason: string | null; mustStop: boolean }> {
	try {
		return { reason: await addAndSave(packs, steps), mustStop: false };
	} catch (error) {
		return { reason: errorMessage(error), mustStop: true };
	}
}

// Sends each product one time only: after an error, the supermarket can have the product all the same.
export async function fillDirectly(packs: ProductToFill[], steps: DirectFillSteps): Promise<DirectFill> {
	const problems: ProductProblem[] = [];
	let sentCount = 0;
	for (const each of packs) {
		const { reason, mustStop } = await fillOne(each, steps);
		sentCount += 1;
		if (reason !== null) problems.push({ productId: each.productId, reason });
		if (mustStop) break;
	}
	return { addedCount: sentCount - problems.length, problems, notSentCount: packs.length - sentCount };
}
