import type { PantrySubtraction } from './household';
import { daysUntilExpiry, isDepleted, type PantryItem } from './pantry';
import { addQuantities, firstNumber, mapValue, quantityText } from './quantity';
import type { Quantity } from './types';
import { amountInBase, findUnit, fromBase, unitKey } from './units';

export interface PantrySubtractionInput {
	pantrySubtraction: PantrySubtraction;
	today: Date;
}

// A loose amount comes from a loose item, and Sous never reduces it.
export interface RequiredAmount {
	quantity: Quantity | null;
	isLoose: boolean;
}

// The amounts of one shopping item before buildShoppingList sums them.
export interface ShoppingAmounts {
	required: RequiredAmount[];
	optional: (Quantity | null)[];
}

export interface PantryCover {
	quantities: Quantity[];
	optionalQuantities: Quantity[];
	isAtHome: boolean;
	note: string | null;
}

function lastNumber({ value }: Quantity): number | null {
	return value.kind === 'range' ? value.end : firstNumber(value);
}

function isZero(quantity: Quantity): boolean {
	return lastNumber(quantity) === 0;
}

// A rest below a millionth of a base unit is float noise: 4.03 kg less 4030 g is zero.
function minus(base: number, used: number): number {
	const rest = base - used;
	return rest < 1e-6 ? 0 : rest;
}

function inUnit(base: number, unit: string | null): number {
	const definition = findUnit(unit);
	return definition ? fromBase(base, definition) : base;
}

// Reduces each quantity that converts to the pantry unit, and returns what is left of the pantry amount in base units.
function reduce(quantities: Quantity[], have: Quantity, amount: number): { quantities: Quantity[]; left: number } {
	let left = amount;
	const reduced = quantities.map((quantity) => {
		if (unitKey(quantity.unit) !== unitKey(have.unit)) return quantity;
		const used = left;
		left = minus(left, amountInBase(lastNumber(quantity) ?? 0, quantity.unit));
		return { ...quantity, value: mapValue(quantity.value, (n) => inUnit(minus(amountInBase(n, quantity.unit), used), quantity.unit)) };
	});
	return { quantities: reduced.filter((quantity) => !isZero(quantity)), left };
}

function pantryNote(item: PantryItem | null): string | null {
	return item ? quantityText(item.quantity) || 'in stock' : null;
}

// Sous never reduces the loose part, so a shopping item with one stays on the list.
export function subtractPantry(amounts: ShoppingAmounts, item: PantryItem | null, input: PantrySubtractionInput): PantryCover {
	const isSubtract = item !== null && input.pantrySubtraction === 'subtract';
	const isExpired = isSubtract && (daysUntilExpiry(item, input.today) ?? 0) < 0;
	const note = isExpired ? 'expired' : pantryNote(item);
	const optionalQuantities = addQuantities(amounts.optional);
	if (!isSubtract || isExpired || isDepleted(item)) {
		return { quantities: addQuantities(amounts.required.map(({ quantity }) => quantity)), optionalQuantities, isAtHome: false, note };
	}
	const loose = amounts.required.filter(({ isLoose }) => isLoose).map(({ quantity }) => quantity);
	const hasLoose = loose.length > 0;
	if (!item.quantity) return { quantities: addQuantities(loose), optionalQuantities: [], isAtHome: !hasLoose, note };
	const recipe = addQuantities(amounts.required.filter(({ isLoose }) => !isLoose).map(({ quantity }) => quantity));
	// A pantry amount that is not a number reduces nothing.
	const required = reduce(recipe, item.quantity, amountInBase(firstNumber(item.quantity.value) ?? 0, item.quantity.unit));
	const optionalLeft = reduce(optionalQuantities, item.quantity, required.left).quantities;
	const quantities = hasLoose ? addQuantities([...required.quantities, ...loose]) : required.quantities;
	const isAtHome = !hasLoose && quantities.length === 0 && optionalLeft.length === 0;
	return { quantities, optionalQuantities: optionalLeft, isAtHome, note };
}
