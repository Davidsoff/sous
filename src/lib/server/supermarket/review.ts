import type { ShoppingItem, ShoppingView } from '../../cooklang/shopping-view';
import type { ReviewItem } from '../../cooklang/supermarket';
import type { ProductChoice } from './proposals';

// The shopping items that are left to buy. The shopping view already keeps the items at home apart.
export function itemsToBuy(view: ShoppingView): ShoppingItem[] {
	return view.aisles.flatMap((aisle) => aisle.items).filter((item) => !item.checked);
}

function reviewItem(item: ShoppingItem, choice: ProductChoice): ReviewItem {
	const { key, name, quantities, optionalQuantities, optionalOnly, sources, loose, pantry } = item;
	return { key, name, quantities, optionalQuantities, optionalOnly, sources, loose, pantry, ...choice };
}

// The new items go first, because they need a decision of the user. A marked item starts deselected, so it needs none.
export async function reviewItems(view: ShoppingView, choiceFor: (item: ShoppingItem) => Promise<ProductChoice>): Promise<ReviewItem[]> {
	const items = await Promise.all(itemsToBuy(view).map(async (item) => reviewItem(item, await choiceFor(item))));
	const isNew = (item: ReviewItem) => item.product === null && !item.neverHere;
	return [...items.filter((item) => isNew(item)), ...items.filter((item) => !isNew(item))];
}
