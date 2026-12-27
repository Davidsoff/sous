import { isCalendarDate } from '../../cooklang/calendar';
import { servingsAmount } from '../../cooklang/dinner';
import type { Menu } from '../../cooklang/menu';
import { firstNumber, scaleQuantity } from '../../cooklang/quantity';
import { countOf, referenceAmount } from '../../cooklang/reference-amount';
import type { ShoppingEntry, ShoppingReference } from '../../cooklang/shopping';
import type { ParsedRecipe, Quantity } from '../../cooklang/types';
import { baseName } from '../paths';
import type { ReadMenu } from '../services/week-menu';

export interface ShoppingLoader {
	recipe(path: string): Promise<ParsedRecipe | null>;
	menu(path: string): Promise<ReadMenu | null>;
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
	const count = countOf(quantity.unit);
	if (count === 'times') return { scale: amount, servings, warning: null };
	if (count === 'servings') return { scale: 1, servings: amount, warning: null };
	return { scale: 1, servings, warning: `Can't scale ${label} by ${String(quantity.unit)}, only by a number or servings` };
}

function menuWarnings({ file, frontMatterProblem, fileProblem }: ReadMenu): string[] {
	if (fileProblem !== null) return [`The week menu ${file} cannot be read, so its dishes are not on this list: ${fileProblem}`];
	if (frontMatterProblem === null) return [];
	return [`The front matter of ${file} cannot be read, so the amounts of its dishes can be wrong: ${frontMatterProblem}`];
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
		const amount = quantity ?? (defaultServings === null ? null : servingsAmount(defaultServings));
		const { factor, problem } = referenceAmount(amount, recipe.meta);
		if (problem) result.warnings.push(`${problem} to scale ${recipe.meta.title ?? 'a recipe'} by`);
		await expandRecipe(path, recipe, (factor ?? 1) * scale, origin, [...trail, path]);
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
		const read = await loader.menu(ref.path);
		if (read) {
			result.warnings.push(...menuWarnings(read).filter((warning) => !result.warnings.includes(warning)));
			await expandMenu(read.menu, ref);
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
