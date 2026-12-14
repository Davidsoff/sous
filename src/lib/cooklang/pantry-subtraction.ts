import type { PantrySubtraction } from './household';
import { daysUntilExpiry, isDepleted, type PantryItem } from './pantry';
import { addQuantities, firstNumber, mapValue, quantityText } from './quantity';
import type { Quantity } from './types';
import { amountInBase, findUnit, fromBase, unitKey } from './units';

export interface SubtractionModeAndDate {
	pantrySubtraction: PantrySubtraction;
	today: Date;
}

// A loose amount comes from a loose item. Sous never reduces it, so a shopping item with one stays on the list.
export interface RequiredAmount {
	quantity: Quantity | null;
	isLoose: boolean;
}

// The amounts of one shopping item before buildShoppingList sums them.
export interface ShoppingAmounts {
	required: RequiredAmount[];
	optional: (Quantity | null)[];
}

export interface AmountsAfterPantry {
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

// Reduces each quantity that converts to the pantry unit. pantryLeft is the rest of the pantry amount in base units.
function reduce(quantities: Quantity[], have: Quantity, amount: number): { quantities: Quantity[]; pantryLeft: number } {
	let pantryLeft = amount;
	const reduced = quantities.map((quantity) => {
		if (unitKey(quantity.unit) !== unitKey(have.unit)) return quantity;
		const used = pantryLeft;
		pantryLeft = minus(pantryLeft, amountInBase(lastNumber(quantity) ?? 0, quantity.unit));
		return { ...quantity, value: mapValue(quantity.value, (n) => inUnit(minus(amountInBase(n, quantity.unit), used), quantity.unit)) };
	});
	return { quantities: reduced.filter((quantity) => !isZero(quantity)), pantryLeft };
}

function pantryNote(item: PantryItem | null): string | null {
	return item ? quantityText(item.quantity) || 'in stock' : null;
}

export function subtractPantry(amounts: ShoppingAmounts, item: PantryItem | null, when: SubtractionModeAndDate): AmountsAfterPantry {
	const isSubtract = item !== null && when.pantrySubtraction === 'subtract';
	const isExpired = isSubtract && (daysUntilExpiry(item, when.today) ?? 0) < 0;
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
	const requiredToBuy = reduce(recipe, item.quantity, amountInBase(firstNumber(item.quantity.value) ?? 0, item.quantity.unit));
	const optionalToBuy = reduce(optionalQuantities, item.quantity, requiredToBuy.pantryLeft).quantities;
	const quantities = hasLoose ? addQuantities([...requiredToBuy.quantities, ...loose]) : requiredToBuy.quantities;
	const isAtHome = !hasLoose && quantities.length === 0 && optionalToBuy.length === 0;
	return { quantities, optionalQuantities: optionalToBuy, isAtHome, note };
}
