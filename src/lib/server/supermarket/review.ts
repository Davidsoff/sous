import type { ShoppingItem, ShoppingView } from '../../cooklang/shopping-view';
import type { Product, ReviewItem } from '../../cooklang/supermarket';

// The shopping items that are left to buy. The shopping view already keeps the items at home apart.
export function itemsToBuy(view: ShoppingView): ShoppingItem[] {
	return view.aisles.flatMap((aisle) => aisle.items).filter((item) => !item.checked);
}

function reviewItem(item: ShoppingItem, product: Product | null): ReviewItem {
	const { key, name, quantities, optionalQuantities, optionalOnly, sources, loose, pantry } = item;
	return { key, name, quantities, optionalQuantities, optionalOnly, sources, loose, pantry, product };
}

// The new items go first, because they need a decision of the user.
export function reviewItems(view: ShoppingView, productOf: (commonName: string) => Product | null): ReviewItem[] {
	const items = itemsToBuy(view).map((item) => reviewItem(item, productOf(item.name)));
	return [...items.filter((item) => item.product === null), ...items.filter((item) => item.product !== null)];
}
