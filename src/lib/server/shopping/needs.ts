import { isCalendarDate } from '../../cooklang/calendar';
import { isServingsUnit } from '../../cooklang/dinner';
import type { Menu } from '../../cooklang/menu';
import { firstNumber, scaleQuantity } from '../../cooklang/quantity';
import type { ShoppingEntry, ShoppingReference } from '../../cooklang/shopping';
import type { ParsedRecipe, Quantity } from '../../cooklang/types';
import { amountInBase, unitKey } from '../../cooklang/units';
import { baseName } from '../paths';

export interface ShoppingLoader {
	recipe(path: string): Promise<ParsedRecipe | null>;
	menu(path: string): Promise<Menu | null>;
}

// A loose item has no source and no date: the user typed it on the shopping list.
export type Need = { name: string; quantity: Quantity | null; optional: boolean } & (
	{ loose: true; date: null } | { loose: false; date: string | null; source: string }
);

interface CollectResult {
	needs: Need[];
	missing: string[];
	warnings: string[];
}

const MAX_DEPTH = 8;

// A plain number multiplies the recipe, `%servings` targets a number of servings,
// any other unit is matched against the recipe's `yield`.
function referenceFactor(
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
	const match = recipe.meta.yield.find((y) => unitKey(y.unit) === unitKey(quantity.unit));
	const yieldAmount = match ? firstNumber(match.value) : null;
	return match && yieldAmount
		? { factor: amountInBase(amount, quantity.unit) / amountInBase(yieldAmount, match.unit), warning: null }
		: { factor: 1, warning: `No yield in ${quantity.unit} to scale ${recipe.meta.title ?? 'a recipe'} by` };
}

// A plain number multiplies the whole menu; `%servings` replaces the menu's default
// servings, used by recipes in it that have no amount of their own.
function menuScale(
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
	return recipe.meta.title ?? baseName(path);
}

// `planned` gives the date of a recipe that the user added on its own, by the path of the recipe.
export async function collectNeeds(
	entries: ShoppingEntry[],
	loader: ShoppingLoader,
	planned: ReadonlyMap<string, string>
): Promise<CollectResult> {
	// What a list entry or a planned dish passes on to the needs of its recipe, and of the recipes in that recipe.
	type Origin = Pick<Need, 'optional' | 'date'>;
	const result: CollectResult = { needs: [], missing: [], warnings: [] };

	const expandRecipe = async (path: string, recipe: ParsedRecipe, factor: number, origin: Origin, trail: string[]) => {
		const source = recipeTitle(path, recipe);
		for (const ingredient of recipe.ingredients) {
			if (ingredient.hidden || ingredient.optional) continue;
			const quantity = scaleQuantity(ingredient.quantity, factor);
			if (ingredient.reference) {
				await expandPath(ingredient.reference, quantity, origin, trail, null);
				continue;
			}
			result.needs.push({ name: ingredient.name, quantity, ...origin, loose: false, source });
		}
	};

	const expandPath = async (
		path: string,
		quantity: Quantity | null,
		origin: Origin,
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
		await expandRecipe(path, recipe, factor * scale, origin, [...trail, path]);
	};

	const expandMenu = async (menu: Menu, ref: ShoppingReference) => {
		const label = ref.path.replace(/\.menu$/v, '');
		const { scale, servings, warning } = menuScale(menu, ref.quantity, label);
		if (warning) result.warnings.push(warning);
		for (const day of menu.days) {
			const origin = { optional: ref.optional, date: day.date !== null && isCalendarDate(day.date) ? day.date : null };
			const dishes = day.meals.flatMap((meal) => meal.entries);
			for (const entry of dishes) {
				if (entry.kind === 'recipe') {
					await expandPath(entry.path, entry.quantity, origin, [], servings, scale);
				} else {
					const quantity = scaleQuantity(entry.quantity, scale);
					result.needs.push({ name: entry.name, quantity, ...origin, loose: false, source: label });
				}
			}
		}
	};

	// Only optional children are expanded, so a ref's own flag says whether it is optional.
	const expandReference = async (ref: ShoppingReference, date: string | null) => {
		const menu = await loader.menu(ref.path);
		if (menu) {
			await expandMenu(menu, ref);
		} else {
			await expandPath(ref.path, ref.quantity, { optional: ref.optional, date }, [], null);
		}
		const source = baseName(ref.path);
		for (const selection of ref.selections) {
			result.needs.push({ name: selection.name, quantity: selection.quantity, optional: true, date, loose: false, source });
		}
		for (const child of ref.children) {
			if (child.optional) await expandReference(child, date);
		}
	};

	for (const entry of entries) {
		if (entry.kind === 'item') {
			result.needs.push({ name: entry.name, quantity: entry.quantity, optional: false, date: null, loose: true });
		} else {
			await expandReference(entry, planned.get(entry.path) ?? null);
		}
	}
	return result;
}
