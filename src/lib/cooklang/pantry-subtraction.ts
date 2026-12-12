import type { PantrySubtraction } from './household';
import type { PantryItem } from './pantry';
import { firstNumber, mapValue } from './quantity';
import type { Quantity } from './types';
import { findUnit } from './units';

export interface PantrySubtractionInput {
	pantrySubtraction: PantrySubtraction;
	today: Date;
}

// The quantities of one shopping item, as buildShoppingList sums them.
export interface ShoppingAmounts {
	quantities: Quantity[];
	optionalQuantities: Quantity[];
}

export interface PantryCover extends ShoppingAmounts {
	isAtHome: boolean;
}

function unitId(unit: string | null): string | undefined {
	return findUnit(unit)?.id ?? unit?.toLowerCase();
}

function isZero({ value }: Quantity): boolean {
	return (value.kind === 'range' ? value.end : value.value) === 0;
}

function reduce(quantities: Quantity[], have: Quantity): Quantity[] {
	// A pantry amount that is not a number reduces nothing.
	const amount = firstNumber(have.value) ?? 0;
	const isSameUnit = (quantity: Quantity) => unitId(quantity.unit) === unitId(have.unit);
	return quantities
		.map((quantity) => (isSameUnit(quantity) ? { ...quantity, value: mapValue(quantity.value, (n) => Math.max(n - amount, 0)) } : quantity))
		.filter((quantity) => !isZero(quantity));
}

// Show mode and a shopping item without a pantry item keep their amounts.
export function subtractPantry(amounts: ShoppingAmounts, item: PantryItem | null, input: PantrySubtractionInput): PantryCover {
	if (!item || input.pantrySubtraction === 'show') return { ...amounts, isAtHome: false };
	const quantities = item.quantity ? reduce(amounts.quantities, item.quantity) : [];
	const optionalQuantities = item.quantity ? amounts.optionalQuantities : [];
	return { quantities, optionalQuantities, isAtHome: quantities.length === 0 && optionalQuantities.length === 0 };
}
