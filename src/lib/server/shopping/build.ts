import { OTHER_AISLE, type AisleIndex, type AisleMatch } from '../../cooklang/aisle';
import { defined } from '../../cooklang/defined';
import { findPantryItem, type PantryItem } from '../../cooklang/pantry';
import { splitPantry, subtractPantry, type ShoppingAmounts, type SubtractionModeAndDate } from '../../cooklang/pantry-subtraction';
import type { AisleGroup, ShoppingItem, ShoppingUse } from '../../cooklang/shopping-view';
import { isChecked, mergeNeeds, type MergedItem } from './items';
import type { Need } from './needs';

// A shopping item that the aisle list does not name goes last, in the Other aisle.
const UNLISTED: Pick<AisleMatch, 'category' | 'categoryIndex' | 'itemIndex'> = {
	category: OTHER_AISLE,
	categoryIndex: Number.MAX_SAFE_INTEGER,
	itemIndex: 0
};

interface ShoppingList {
	aisles: AisleGroup[];
	atHome: ShoppingItem[];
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

function toItem(
	merged: MergedItem,
	pantry: PantryItem[],
	checked: Map<string, boolean>,
	subtraction: SubtractionModeAndDate
): { item: ShoppingItem; isAtHome: boolean } {
	const { key, name, names, needs } = merged;
	const inPantry = [name, ...names].map((n) => findPantryItem(pantry, n)).find(Boolean) ?? null;
	const { quantities, optionalQuantities, isAtHome, note } = subtractPantry(amountsOf(needs), inPantry, subtraction);
	const item = {
		key,
		name,
		quantities,
		optionalQuantities,
		...originOf(needs),
		checked: isChecked(merged, checked),
		pantry: note,
		uses: usesOf(needs, inPantry, subtraction)
	};
	return { item, isAtHome };
}

export function buildShoppingList(
	needs: Need[],
	aisle: AisleIndex,
	pantry: PantryItem[],
	checked: Map<string, boolean>,
	subtraction: SubtractionModeAndDate
): ShoppingList {
	const aisles = new Map<string, { index: number; items: { itemIndex: number; item: ShoppingItem; isAtHome: boolean }[] }>();
	for (const merged of mergeNeeds(needs, aisle)) {
		const { category: aisleName, categoryIndex, itemIndex } = merged.match ?? UNLISTED;
		const group = aisles.get(aisleName) ?? { index: categoryIndex, items: [] };
		group.items.push({ itemIndex, ...toItem(merged, pantry, checked, subtraction) });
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
	// "Already at home" keeps the aisle order, but it is not an aisle.
	return {
		aisles: sorted
			.map(({ name, items: built }) => ({ name, items: built.filter((b) => !b.isAtHome).map((b) => b.item) }))
			.filter((group) => group.items.length > 0),
		atHome: sorted.flatMap((group) => group.items.filter((b) => b.isAtHome).map((b) => b.item))
	};
}
