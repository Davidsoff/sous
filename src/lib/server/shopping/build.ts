import { matchAisle, normalizeName, type AisleIndex, type AisleMatch } from '../../cooklang/aisle';
import { findPantryItem, type PantryItem } from '../../cooklang/pantry';
import { subtractPantry, type RequiredAmount, type SubtractionModeAndDate } from '../../cooklang/pantry-subtraction';
import { OTHER, type AisleGroup, type ShoppingItem } from '../../cooklang/shopping-view';
import type { Quantity } from '../../cooklang/types';
import type { Need } from './needs';

interface ShoppingList {
	aisles: AisleGroup[];
	atHome: ShoppingItem[];
}

interface Building {
	key: string;
	name: string;
	sources: string[];
	loose: boolean;
	optionalOnly: boolean;
	required: RequiredAmount[];
	optional: (Quantity | null)[];
	categoryIndex: number;
	itemIndex: number;
	category: string;
	names: Set<string>;
}

function emptyBuilding(key: string, need: Need, match: AisleMatch | null): Building {
	return {
		key,
		name: match ? match.commonName : need.name.trim(),
		sources: [],
		loose: false,
		optionalOnly: true,
		required: [],
		optional: [],
		categoryIndex: match ? match.categoryIndex : Number.MAX_SAFE_INTEGER,
		itemIndex: match ? match.itemIndex : 0,
		category: match ? match.category : OTHER,
		names: new Set()
	};
}

function toItem(
	building: Building,
	pantry: PantryItem[],
	checked: Map<string, boolean>,
	subtraction: SubtractionModeAndDate
): { item: ShoppingItem; isAtHome: boolean } {
	const { key, name, sources, loose, optionalOnly } = building;
	const names = [...new Set([key, ...building.names])];
	const inPantry = [name, ...building.names].map((n) => findPantryItem(pantry, n)).find(Boolean) ?? null;
	const { quantities, optionalQuantities, isAtHome, note } = subtractPantry(building, inPantry, subtraction);
	const item = {
		key,
		name,
		quantities,
		optionalQuantities,
		sources,
		loose,
		optionalOnly,
		checked: names.some((n) => checked.get(n) === true),
		pantry: note,
		names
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
	const items = new Map<string, Building>();
	for (const need of needs) {
		const match = matchAisle(aisle, need.name);
		const key = normalizeName(match ? match.commonName : need.name);
		const building = items.get(key) ?? emptyBuilding(key, need, match);
		items.set(key, building);
		building.names.add(normalizeName(need.name));
		if (need.optional) building.optional.push(need.quantity);
		else building.required.push({ quantity: need.quantity, isLoose: need.loose });
		if (!need.optional) building.optionalOnly = false;
		if (need.loose) building.loose = true;
		else if (!building.sources.includes(need.source)) building.sources.push(need.source);
	}

	const aisles = new Map<string, { index: number; items: { itemIndex: number; item: ShoppingItem; isAtHome: boolean }[] }>();
	for (const building of items.values()) {
		const group = aisles.get(building.category) ?? { index: building.categoryIndex, items: [] };
		group.items.push({ itemIndex: building.itemIndex, ...toItem(building, pantry, checked, subtraction) });
		aisles.set(building.category, group);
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
