import { matchAisle, normalizeName, type AisleIndex, type AisleMatch } from './aisle';
import { isServingsUnit } from './dinner';
import type { Menu } from './menu';
import { findPantryItem, type PantryItem } from './pantry';
import { subtractPantry, type PantrySubtractionInput } from './pantry-subtraction';
import { addQuantities, firstNumber, parseQuantity, quantityText, scaleQuantity } from './quantity';
import type { ShoppingEntry, ShoppingReference } from './shopping';
import type { ParsedRecipe, Quantity } from './types';
import { amountInBase, unitKey } from './units';

export interface ShoppingLoader {
	recipe(path: string): Promise<ParsedRecipe | null>;
	menu(path: string): Promise<Menu | null>;
}

export interface Need {
	name: string;
	quantity: Quantity | null;
	optional: boolean;
	source: string;
}

export interface CollectResult {
	needs: Need[];
	missing: string[];
	warnings: string[];
}

const MAX_DEPTH = 8;

function yields(recipe: ParsedRecipe): Quantity[] {
	const { yield: raw } = recipe.meta.custom;
	// A missing yield parses to a quantity without a unit, and such a yield never matches.
	const list = Array.isArray(raw) ? raw : [raw];
	return list.map((item) => parseQuantity(String(item))).filter((q): q is Quantity => q !== null);
}

// A plain number multiplies the recipe, `%servings` targets a number of servings,
// any other unit is matched against the recipe's `yield`.
export function referenceFactor(
	recipe: ParsedRecipe,
	quantity: Quantity | null,
	defaultServings: number | null = null
): { factor: number; warning: string | null } {
	if (!quantity) {
		return { factor: defaultServings === null ? 1 : defaultServings / (recipe.meta.servings ?? 1), warning: null };
	}
	const amount = firstNumber(quantity.value);
	if (amount === null) return { factor: 1, warning: null };
	if (!quantity.unit?.trim()) return { factor: amount, warning: null };
	if (isServingsUnit(quantity.unit)) return { factor: amount / (recipe.meta.servings ?? 1), warning: null };
	const match = yields(recipe).find((y) => unitKey(y.unit) === unitKey(quantity.unit));
	const yieldAmount = match ? firstNumber(match.value) : null;
	return match && yieldAmount
		? { factor: amountInBase(amount, quantity.unit) / amountInBase(yieldAmount, match.unit), warning: null }
		: { factor: 1, warning: `No yield in ${quantity.unit} to scale ${recipe.meta.title ?? 'a recipe'} by` };
}

// A plain number multiplies the whole menu; `%servings` replaces the menu's default
// servings, used by recipes in it that have no amount of their own.
export function menuScale(
	menu: Menu,
	quantity: Quantity | null,
	label: string
): { scale: number; servings: number | null; warning: string | null } {
	const { servings: metaServings } = menu.meta;
	const servings = typeof metaServings === 'number' ? metaServings : null;
	const amount = quantity ? firstNumber(quantity.value) : null;
	if (!quantity || amount === null) return { scale: 1, servings, warning: null };
	if (!quantity.unit?.trim()) return { scale: amount, servings, warning: null };
	if (isServingsUnit(quantity.unit)) return { scale: 1, servings: amount, warning: null };
	return { scale: 1, servings, warning: `Can't scale ${label} by ${quantity.unit}, only by a number or servings` };
}

function recipeTitle(path: string, recipe: ParsedRecipe): string {
	return recipe.meta.title ?? path.split('/').pop() ?? path;
}

export async function collectNeeds(entries: ShoppingEntry[], loader: ShoppingLoader): Promise<CollectResult> {
	const result: CollectResult = { needs: [], missing: [], warnings: [] };

	const expandRecipe = async (path: string, recipe: ParsedRecipe, factor: number, isOptional: boolean, trail: string[]) => {
		const source = recipeTitle(path, recipe);
		for (const ingredient of recipe.ingredients) {
			if (ingredient.hidden || ingredient.optional) continue;
			const quantity = scaleQuantity(ingredient.quantity, factor);
			if (ingredient.reference) {
				await expandPath(ingredient.reference, quantity, isOptional, trail, null);
				continue;
			}
			result.needs.push({ name: ingredient.name, quantity, optional: isOptional, source });
		}
	};

	const expandPath = async (
		path: string,
		quantity: Quantity | null,
		isOptional: boolean,
		trail: string[],
		defaultServings: number | null,
		scale = 1
	) => {
		if (trail.includes(path) || trail.length >= MAX_DEPTH) {
			result.warnings.push(`Skipped ${path}: it refers back to itself`);
			return;
		}
		const recipe = await loader.recipe(path);
		if (!recipe) {
			result.missing.push(path);
			return;
		}
		const { factor, warning } = referenceFactor(recipe, quantity, defaultServings);
		if (warning) result.warnings.push(warning);
		await expandRecipe(path, recipe, factor * scale, isOptional, [...trail, path]);
	};

	const expandMenu = async (menu: Menu, ref: ShoppingReference) => {
		const label = ref.path.replace(/\.menu$/v, '');
		const { scale, servings, warning } = menuScale(menu, ref.quantity, label);
		if (warning) result.warnings.push(warning);
		const entries = menu.days.flatMap((day) => day.meals.flatMap((meal) => meal.entries));
		for (const entry of entries) {
			if (entry.kind === 'recipe') {
				await expandPath(entry.path, entry.quantity, ref.optional, [], servings, scale);
			} else {
				const quantity = scaleQuantity(entry.quantity, scale);
				result.needs.push({ name: entry.name, quantity, optional: ref.optional, source: label });
			}
		}
	};

	// Only optional children are expanded, so a ref's own flag says whether it is optional.
	const expandReference = async (ref: ShoppingReference) => {
		const menu = await loader.menu(ref.path);
		if (menu) {
			await expandMenu(menu, ref);
		} else {
			await expandPath(ref.path, ref.quantity, ref.optional, [], null);
		}
		const source = ref.path.split('/').pop() ?? ref.path;
		for (const selection of ref.selections) {
			result.needs.push({ name: selection.name, quantity: selection.quantity, optional: true, source });
		}
		for (const child of ref.children) {
			if (child.optional) await expandReference(child);
		}
	};

	for (const entry of entries) {
		if (entry.kind === 'item') {
			result.needs.push({ name: entry.name, quantity: entry.quantity, optional: false, source: ADDED_BY_HAND });
		} else {
			await expandReference(entry);
		}
	}
	return result;
}

export interface ShoppingRow {
	key: string;
	name: string;
	quantities: Quantity[];
	optionalQuantities: Quantity[];
	sources: string[];
	optionalOnly: boolean;
	checked: boolean;
	pantry: string | null;
	// Every normalized name merged into this row, so check-offs under a synonym can be undone.
	names: string[];
}

export interface ShoppingGroup {
	name: string;
	rows: ShoppingRow[];
}

export interface ShoppingList {
	groups: ShoppingGroup[];
	atHome: ShoppingRow[];
}

interface Building {
	key: string;
	name: string;
	sources: string[];
	optionalOnly: boolean;
	required: (Quantity | null)[];
	optional: (Quantity | null)[];
	categoryIndex: number;
	itemIndex: number;
	category: string;
	names: Set<string>;
}

export const ADDED_BY_HAND = 'Added by hand';
export const OTHER = 'Other';

function emptyBuilding(key: string, need: Need, match: AisleMatch | null): Building {
	return {
		key,
		name: match ? match.commonName : need.name.trim(),
		sources: [],
		optionalOnly: true,
		required: [],
		optional: [],
		categoryIndex: match ? match.categoryIndex : Number.MAX_SAFE_INTEGER,
		itemIndex: match ? match.itemIndex : 0,
		category: match ? match.category : OTHER,
		names: new Set()
	};
}

function toRow(
	building: Building,
	pantry: PantryItem[],
	checked: Map<string, boolean>,
	subtraction: PantrySubtractionInput
): { row: ShoppingRow; isAtHome: boolean } {
	const { key, name, sources, optionalOnly } = building;
	const names = [...new Set([key, ...building.names])];
	const inPantry = [name, ...building.names].map((n) => findPantryItem(pantry, n)).find(Boolean) ?? null;
	const { quantities, optionalQuantities, isAtHome } = subtractPantry(
		{ quantities: addQuantities(building.required), optionalQuantities: addQuantities(building.optional) },
		inPantry,
		subtraction
	);
	const row = {
		key,
		name,
		quantities,
		optionalQuantities,
		sources,
		optionalOnly,
		checked: names.some((n) => checked.get(n) === true),
		pantry: inPantry ? quantityText(inPantry.quantity) || 'in stock' : null,
		names
	};
	return { row, isAtHome };
}

export function buildShoppingList(
	needs: Need[],
	aisle: AisleIndex,
	pantry: PantryItem[],
	checked: Map<string, boolean>,
	subtraction: PantrySubtractionInput
): ShoppingList {
	const rows = new Map<string, Building>();
	for (const need of needs) {
		const match = matchAisle(aisle, need.name);
		const key = normalizeName(match ? match.commonName : need.name);
		const building = rows.get(key) ?? emptyBuilding(key, need, match);
		rows.set(key, building);
		building.names.add(normalizeName(need.name));
		(need.optional ? building.optional : building.required).push(need.quantity);
		if (!need.optional) building.optionalOnly = false;
		if (!building.sources.includes(need.source)) building.sources.push(need.source);
	}

	const groups = new Map<string, { index: number; rows: { itemIndex: number; row: ShoppingRow; isAtHome: boolean }[] }>();
	for (const building of rows.values()) {
		const group = groups.get(building.category) ?? { index: building.categoryIndex, rows: [] };
		group.rows.push({ itemIndex: building.itemIndex, ...toRow(building, pantry, checked, subtraction) });
		groups.set(building.category, group);
	}

	const sorted = [...groups]
		.toSorted(([a, ga], [b, gb]) => ga.index - gb.index || a.localeCompare(b))
		.map(([name, group]) => {
			return {
				name,
				rows: group.rows.toSorted((a, b) => a.itemIndex - b.itemIndex || a.row.name.localeCompare(b.row.name))
			};
		});
	// "Already at home" keeps the aisle order, but it is not an aisle.
	return {
		groups: sorted
			.map(({ name, rows: built }) => ({ name, rows: built.filter((b) => !b.isAtHome).map((b) => b.row) }))
			.filter((group) => group.rows.length > 0),
		atHome: sorted.flatMap((group) => group.rows.filter((b) => b.isAtHome).map((b) => b.row))
	};
}
