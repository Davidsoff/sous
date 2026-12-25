import { OTHER_AISLE, type AisleIndex, type AisleMatch } from '../../cooklang/aisle';
import { defined } from '../../cooklang/defined';
import { basketCover, inBasketUnder, type InBasketLog } from '../../cooklang/in-basket';
import { findPantryItem, type PantryItem } from '../../cooklang/pantry';
import { splitPantry, subtractPantry, type ShoppingAmounts, type SubtractionModeAndDate } from '../../cooklang/pantry-subtraction';
import type { ShoppingItem, ShoppingUse, ShoppingView } from '../../cooklang/shopping-view';
import { isChecked, mergeNeeds, type MergedItem } from './items';
import type { Need } from './needs';

// A shopping item that the aisle list does not name goes last, in the Other aisle.
const UNLISTED: Pick<AisleMatch, 'category' | 'categoryIndex' | 'itemIndex'> = {
	category: OTHER_AISLE,
	categoryIndex: Number.MAX_SAFE_INTEGER,
	itemIndex: 0
};

type ShoppingList = Pick<ShoppingView, 'aisles' | 'atHome' | 'inBasket'>;

// The data files that change what is left to buy.
interface Coverage {
	pantry: PantryItem[];
	checked: Map<string, boolean>;
	inBasket: InBasketLog;
	subtraction: SubtractionModeAndDate;
}

interface BuiltItem {
	item: ShoppingItem;
	place: 'aisle' | 'at-home' | 'in-basket';
}

function originOf(needs: Need[]): Pick<ShoppingUse, 'sources' | 'loose' | 'optionalOnly'> {
	return {
		sources: [...new Set(needs.filter((need) => !need.loose).map((need) => need.source))],
		loose: needs.some((need) => need.loose),
		optionalOnly: needs.every((need) => need.optional)
	};
}

function amountsOf(needs: Need[]): ShoppingAmounts {
	return {
		required: needs.filter((need) => !need.optional).map((need) => ({ quantity: need.quantity, isLoose: need.loose })),
		optional: needs.filter((need) => need.optional).map((need) => need.quantity)
	};
}

function usesOf(needs: Need[], inPantry: PantryItem | null, subtraction: SubtractionModeAndDate): ShoppingUse[] {
	const dates = [...new Set(needs.flatMap((need) => need.date ?? []))].toSorted((a, b) => a.localeCompare(b));
	const uses = [...dates, null]
		.map((date) => ({ date, onDate: needs.filter((need) => need.date === date) }))
		.filter(({ onDate }) => onDate.length > 0)
		.map(({ date, onDate }) => ({ date, ...amountsOf(onDate), origin: originOf(onDate) }));
	const split = splitPantry(uses, inPantry, subtraction);
	return uses.map(({ date, origin }, index) => {
		const { isAtHome: covered, ...amounts } = defined(split[index]);
		return { date, ...amounts, covered, ...origin };
	});
}

function placeOf({ isCovered, isInBasket, isAtHome }: Record<'isCovered' | 'isInBasket' | 'isAtHome', boolean>): BuiltItem['place'] {
	if (isCovered && isInBasket) return 'in-basket';
	// Without an amount in basket, the amounts that arrived cover the item.
	return isCovered || isAtHome ? 'at-home' : 'aisle';
}

function toItem(merged: MergedItem, { pantry, checked: checkOffs, inBasket: log, subtraction }: Coverage): BuiltItem {
	const { key, name, names, needs } = merged;
	const inPantry = [name, ...names].map((n) => findPantryItem(pantry, n)).find(Boolean) ?? null;
	const afterPantry = subtractPantry(amountsOf(needs), inPantry, subtraction);
	const checked = isChecked(merged, checkOffs);
	const { amounts: inBasket, quantities: basketQuantities } = inBasketUnder(log, checked ? [] : names);
	const cover = basketCover(basketQuantities);
	const { missing: quantities } = cover(afterPantry.quantities);
	const { missing: optionalQuantities } = cover(afterPantry.optionalQuantities);
	const item = {
		key,
		name,
		quantities,
		optionalQuantities,
		...originOf(needs),
		checked,
		pantry: afterPantry.note,
		inBasket,
		uses: usesOf(needs, inPantry, subtraction)
	};
	const isCovered = basketQuantities.length > 0 && quantities.length === 0 && optionalQuantities.length === 0;
	return { item, place: placeOf({ isCovered, isInBasket: inBasket.length > 0, isAtHome: afterPantry.isAtHome }) };
}

export function buildShoppingList(needs: Need[], aisle: AisleIndex, coverage: Coverage): ShoppingList {
	const aisles = new Map<string, { index: number; items: ({ itemIndex: number } & BuiltItem)[] }>();
	for (const merged of mergeNeeds(needs, aisle)) {
		const { category: aisleName, categoryIndex, itemIndex } = merged.match ?? UNLISTED;
		const group = aisles.get(aisleName) ?? { index: categoryIndex, items: [] };
		group.items.push({ itemIndex, ...toItem(merged, coverage) });
		aisles.set(aisleName, group);
	}

	const sorted = [...aisles]
		// Each aisle has its own index, so the order needs no tie-break.
		.toSorted(([, a], [, b]) => a.index - b.index)
		.map(([name, group]) => {
			return {
				name,
				items: group.items.toSorted((a, b) => a.itemIndex - b.itemIndex || a.item.name.localeCompare(b.item.name))
			};
		});
	// "Already at home" and "In basket" keep the aisle order, but they are not aisles.
	const itemsIn = (place: BuiltItem['place']) => sorted.flatMap((group) => group.items.filter((b) => b.place === place).map((b) => b.item));
	return {
		aisles: sorted
			.map(({ name, items: built }) => ({ name, items: built.filter((b) => b.place === 'aisle').map((b) => b.item) }))
			.filter((group) => group.items.length > 0),
		atHome: itemsIn('at-home'),
		inBasket: itemsIn('in-basket')
	};
}
