import type { ShoppingItem, ShoppingUse } from '../../lib/cooklang/shopping-view';

export function shoppingItem(name: string, extra: Partial<ShoppingItem> = {}): ShoppingItem {
	return {
		key: name.toLowerCase(),
		name,
		quantities: [],
		optionalQuantities: [],
		sources: [],
		loose: false,
		optionalOnly: false,
		checked: false,
		pantry: null,
		uses: [],
		...extra
	};
}

export function shoppingUse(date: string | null, extra: Partial<ShoppingUse> = {}): ShoppingUse {
	return {
		date,
		quantities: [],
		optionalQuantities: [],
		atHome: [],
		optionalAtHome: [],
		covered: false,
		sources: [],
		loose: false,
		optionalOnly: false,
		...extra
	};
}
