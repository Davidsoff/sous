import type { AisleIndex } from '../../cooklang/aisle';
import { findPantryItem, type PantryItem } from '../../cooklang/pantry';
import { subtractPantry, type SubtractionModeAndDate } from '../../cooklang/pantry-subtraction';
import { OTHER, type AisleGroup, type ShoppingItem } from '../../cooklang/shopping-view';
import { isChecked, mergeNeeds, type MergedItem } from './items';
import type { Need } from './needs';

interface ShoppingList {
	aisles: AisleGroup[];
	atHome: ShoppingItem[];
}

function toItem(
	merged: MergedItem,
	pantry: PantryItem[],
	checked: Map<string, boolean>,
	subtraction: SubtractionModeAndDate
): { item: ShoppingItem; isAtHome: boolean } {
	const { key, name, names, needs } = merged;
	const amounts = {
		required: needs.filter((need) => !need.optional).map((need) => ({ quantity: need.quantity, isLoose: need.loose })),
		optional: needs.filter((need) => need.optional).map((need) => need.quantity)
	};
	const inPantry = [name, ...names].map((n) => findPantryItem(pantry, n)).find(Boolean) ?? null;
	const { quantities, optionalQuantities, isAtHome, note } = subtractPantry(amounts, inPantry, subtraction);
	const item = {
		key,
		name,
		quantities,
		optionalQuantities,
		sources: [...new Set(needs.filter((need) => !need.loose).map((need) => need.source))],
		loose: needs.some((need) => need.loose),
		optionalOnly: needs.every((need) => need.optional),
		checked: isChecked(merged, checked),
		pantry: note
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
		const { match } = merged;
		const category = match ? match.category : OTHER;
		const group = aisles.get(category) ?? { index: match ? match.categoryIndex : Number.MAX_SAFE_INTEGER, items: [] };
		group.items.push({ itemIndex: match ? match.itemIndex : 0, ...toItem(merged, pantry, checked, subtraction) });
		aisles.set(category, group);
	}

	const sorted = [...aisles]
		.toSorted(([a, ga], [b, gb]) => ga.index - gb.index || a.localeCompare(b))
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
