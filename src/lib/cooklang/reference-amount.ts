import { isServingsUnit, servingsLabel } from './dinner';
import { firstNumber, quantityText } from './quantity';
import type { Quantity, RecipeMeta } from './types';
import { amountInBase, unitKey } from './units';

export type RecipeSize = Pick<RecipeMeta, 'servings' | 'yield'>;

interface ReferenceAmount {
	// Null if Sous cannot use the amount. The recipe then keeps the amounts that it is written with.
	factor: number | null;
	servings: number | null;
	text: string;
	// Why Sous cannot use an amount with a number.
	problem: string | null;
}

// Null for a unit that only the yield of a recipe can explain.
export function countOf(unit: string | null): 'times' | 'servings' | null {
	if (!unit?.trim()) return 'times';
	return isServingsUnit(unit) ? 'servings' : null;
}

function yieldFactor(amount: number, unit: string | null, recipe: RecipeSize): number | null {
	const match = recipe.yield.find((each) => unitKey(each.unit) === unitKey(unit));
	const yieldAmount = match ? firstNumber(match.value) : null;
	return match && yieldAmount ? amountInBase(amount, unit) / amountInBase(yieldAmount, match.unit) : null;
}

// A plain number multiplies the recipe, and `%servings` gives a number of servings. Sous looks up a different unit in the yield.
// To work with an amount of servings, a recipe without recipe servings counts as 1 serving.
export function referenceAmount(quantity: Quantity | null, recipe: RecipeSize): ReferenceAmount {
	if (!quantity) {
		return { factor: 1, servings: recipe.servings, text: recipe.servings === null ? '' : servingsLabel(recipe.servings), problem: null };
	}
	const text = quantityText(quantity);
	const amount = firstNumber(quantity.value);
	if (amount === null) return { factor: null, servings: null, text, problem: null };
	const count = countOf(quantity.unit);
	if (count === 'servings')
		return { factor: amount / (recipe.servings ?? 1), servings: amount, text: servingsLabel(amount), problem: null };
	const factor = count === 'times' ? amount : yieldFactor(amount, quantity.unit, recipe);
	if (factor === null) return { factor, servings: null, text, problem: `No yield in ${String(quantity.unit)}` };
	// The rounding removes the noise of a division, such as 5.999999999999999 servings.
	const servings = recipe.servings === null ? null : Math.round(factor * recipe.servings * 1000) / 1000;
	if (count === null) return { factor, servings, text, problem: null };
	return { factor, servings, text: servings === null ? `× ${text}` : servingsLabel(servings), problem: null };
}
