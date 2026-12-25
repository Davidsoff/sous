import type { ShoppingItem, ShoppingView } from '../../cooklang/shopping-view';
import type { ReviewItem } from '../../cooklang/supermarket';
import type { MatchFinder } from './matches';

// The shopping items that are left to buy. The shopping view already keeps the items at home apart.
export function itemsToBuy(view: ShoppingView): ShoppingItem[] {
	return view.aisles.flatMap((aisle) => aisle.items).filter((item) => !item.checked);
}

function reviewItem(item: ShoppingItem, match: ReturnType<MatchFinder>): ReviewItem {
	const { key, name, quantities, optionalQuantities, optionalOnly, sources, loose, pantry } = item;
	return { key, name, quantities, optionalQuantities, optionalOnly, sources, loose, pantry, ...match };
}

// The new items go first, because they need a decision of the user. A marked item starts deselected, so it needs none.
export function reviewItems(view: ShoppingView, matchOf: MatchFinder): ReviewItem[] {
	const items = itemsToBuy(view).map((item) => reviewItem(item, matchOf(item.name)));
	const isNew = (item: ReviewItem) => item.product === null && !item.neverHere;
	return [...items.filter((item) => isNew(item)), ...items.filter((item) => !isNew(item))];
}
