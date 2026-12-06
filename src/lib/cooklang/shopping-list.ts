import { matchAisle, normalizeName, type AisleIndex } from './aisle';
import type { Menu } from './menu';
import { findPantryItem, type PantryItem } from './pantry';
import { addQuantities, firstNumber, parseQuantity, quantityText, scaleQuantity } from './quantity';
import type { ShoppingEntry, ShoppingRef } from './shopping';
import type { ParsedRecipe, Quantity } from './types';
import { findUnit, toBase } from './units';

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
	const raw = recipe.meta.custom.yield;
	// A missing yield parses to a quantity without a unit, and such a yield never matches.
	const list = Array.isArray(raw) ? raw : [raw];
	return list.map((item) => parseQuantity(String(item))).filter((q): q is Quantity => q !== null);
}

function sameUnit(a: string | null, b: string | null): boolean {
	const ua = findUnit(a);
	const ub = findUnit(b);
	if (ua && ub) return ua.dimension === ub.dimension;
	const loose = (unit: string | null) => (unit ?? '').trim().toLowerCase();
	return loose(a) === loose(b);
}

function inBase(amount: number, unit: string | null): number {
	const def = findUnit(unit);
	return def ? toBase(amount, def) : amount;
}

// A plain number multiplies the recipe, `%servings` targets a number of servings,
// any other unit is matched against the recipe's `yield`.
export function referenceFactor(recipe: ParsedRecipe, quantity: Quantity | null, defaultServings: number | null = null): { factor: number; warning: string | null } {
	if (!quantity) {
		if (defaultServings === null) return { factor: 1, warning: null };
		return { factor: defaultServings / (recipe.meta.servings ?? 1), warning: null };
	}
	const amount = firstNumber(quantity.value);
	if (amount === null) return { factor: 1, warning: null };
	const unit = quantity.unit?.trim().toLowerCase() ?? null;
	if (!unit) return { factor: amount, warning: null };
	if (unit === 'servings' || unit === 'serving') {
		return { factor: amount / (recipe.meta.servings ?? 1), warning: null };
	}
	const match = yields(recipe).find((y) => sameUnit(y.unit, quantity.unit));
	const yieldAmount = match ? firstNumber(match.value) : null;
	if (!match || !yieldAmount) {
		return { factor: 1, warning: `No yield in ${quantity.unit} to scale ${recipe.meta.title ?? 'a recipe'} by` };
	}
	return { factor: inBase(amount, quantity.unit) / inBase(yieldAmount, match.unit), warning: null };
}

// A plain number multiplies the whole menu; `%servings` replaces the menu's default
// servings, used by recipes in it that have no amount of their own.
export function menuScale(menu: Menu, quantity: Quantity | null, label: string): { scale: number; servings: number | null; warning: string | null } {
	const servings = typeof menu.meta.servings === 'number' ? menu.meta.servings : null;
	const amount = quantity ? firstNumber(quantity.value) : null;
	if (!quantity || amount === null) return { scale: 1, servings, warning: null };
	const unit = quantity.unit?.trim().toLowerCase() ?? '';
	if (!unit) return { scale: amount, servings, warning: null };
	if (unit === 'servings' || unit === 'serving') return { scale: 1, servings: amount, warning: null };
	return { scale: 1, servings, warning: `Can't scale ${label} by ${quantity.unit}, only by a number or servings` };
}

function recipeTitle(path: string, recipe: ParsedRecipe): string {
	return recipe.meta.title ?? path.split('/').pop() ?? path;
}

export async function collectNeeds(entries: ShoppingEntry[], loader: ShoppingLoader): Promise<CollectResult> {
	const result: CollectResult = { needs: [], missing: [], warnings: [] };

	const expandRecipe = async (path: string, recipe: ParsedRecipe, factor: number, optional: boolean, trail: string[]) => {
		const source = recipeTitle(path, recipe);
		for (const ingredient of recipe.ingredients) {
			if (ingredient.hidden || ingredient.optional) continue;
			const quantity = scaleQuantity(ingredient.quantity, factor);
			if (ingredient.reference) {
				await expandPath(ingredient.reference, quantity, optional, trail, null);
				continue;
			}
			result.needs.push({ name: ingredient.name, quantity, optional, source });
		}
	};

	const expandPath = async (path: string, quantity: Quantity | null, optional: boolean, trail: string[], defaultServings: number | null, scale = 1) => {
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
		await expandRecipe(path, recipe, factor * scale, optional, [...trail, path]);
	};

	// Only optional children are expanded, so a ref's own flag says whether it is optional.
	const expandRef = async (ref: ShoppingRef) => {
		const isOptional = ref.optional;
		const menu = await loader.menu(ref.path);
		if (menu) {
			const label = ref.path.replace(/\.menu$/, '');
			const { scale, servings, warning } = menuScale(menu, ref.quantity, label);
			if (warning) result.warnings.push(warning);
			for (const day of menu.days) {
				for (const meal of day.meals) {
					for (const entry of meal.entries) {
						if (entry.kind === 'recipe') {
							await expandPath(entry.path, entry.quantity, isOptional, [], servings, scale);
						} else {
							const quantity = scaleQuantity(entry.quantity, scale);
							result.needs.push({ name: entry.name, quantity, optional: isOptional, source: label });
						}
					}
				}
			}
		} else {
			await expandPath(ref.path, ref.quantity, isOptional, [], null);
		}
		const source = ref.path.split('/').pop() ?? ref.path;
		for (const selection of ref.selections) {
			result.needs.push({ name: selection.name, quantity: selection.quantity, optional: true, source });
		}
		for (const child of ref.children) {
			if (child.optional) await expandRef(child);
		}
	};

	for (const entry of entries) {
		if (entry.kind === 'item') {
			result.needs.push({ name: entry.name, quantity: entry.quantity, optional: false, source: ADDED_BY_HAND });
		} else {
			await expandRef(entry);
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

interface Building {
	key: string;
	name: string;
	sources: string[];
	optionalOnly: boolean;
	required: Array<Quantity | null>;
	optional: Array<Quantity | null>;
	categoryIndex: number;
	itemIndex: number;
	category: string;
	names: Set<string>;
}

export const ADDED_BY_HAND = 'Added by hand';
export const OTHER = 'Other';

export function buildShoppingList(
	needs: Need[],
	aisle: AisleIndex,
	pantry: PantryItem[],
	checked: Map<string, boolean>
): ShoppingGroup[] {
	const rows = new Map<string, Building>();
	for (const need of needs) {
		const match = matchAisle(aisle, need.name);
		const key = normalizeName(match ? match.commonName : need.name);
		let building = rows.get(key);
		if (!building) {
			building = {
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
			rows.set(key, building);
		}
		building.names.add(normalizeName(need.name));
		(need.optional ? building.optional : building.required).push(need.quantity);
		if (!need.optional) building.optionalOnly = false;
		if (!building.sources.includes(need.source)) building.sources.push(need.source);
	}

	const groups = new Map<string, { index: number; rows: Array<{ itemIndex: number; row: ShoppingRow }> }>();
	for (const building of rows.values()) {
		const { key, name, sources, optionalOnly } = building;
		const names = [...new Set([key, ...building.names])];
		const inPantry = [name, ...building.names].map((n) => findPantryItem(pantry, n)).find(Boolean);
		const row: ShoppingRow = {
			key,
			name,
			quantities: addQuantities(building.required),
			optionalQuantities: addQuantities(building.optional),
			sources,
			optionalOnly,
			checked: names.some((n) => checked.get(n) === true),
			pantry: inPantry ? quantityText(inPantry.quantity) || 'in stock' : null,
			names
		};
		const group = groups.get(building.category) ?? { index: building.categoryIndex, rows: [] };
		group.rows.push({ itemIndex: building.itemIndex, row });
		groups.set(building.category, group);
	}

	return [...groups.entries()]
		.sort(([a, ga], [b, gb]) => ga.index - gb.index || a.localeCompare(b))
		.map(([name, group]) => ({
			name,
			rows: group.rows
				.sort((a, b) => a.itemIndex - b.itemIndex || a.row.name.localeCompare(b.row.name))
				.map((b) => b.row)
		}));
}
