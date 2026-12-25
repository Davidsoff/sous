import type { ShoppingItem, ShoppingView } from '../../cooklang/shopping-view';
import type { ReviewItem } from '../../cooklang/supermarket';

function reviewItem(item: ShoppingItem): ReviewItem {
	const { key, name, quantities, optionalQuantities, optionalOnly, sources, loose, pantry } = item;
	return { key, name, quantities, optionalQuantities, optionalOnly, sources, loose, pantry };
}

// The shopping items that are left to buy. The shopping view already keeps the items at home apart.
export function reviewItems(view: ShoppingView): ReviewItem[] {
	const items = view.aisles.flatMap((aisle) => aisle.items);
	return items.filter((item) => !item.checked).map((item) => reviewItem(item));
}
