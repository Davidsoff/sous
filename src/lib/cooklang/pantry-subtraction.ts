import { toIsoDate } from './calendar';
import { defined } from './defined';
import type { PantrySubtraction } from './household';
import { daysUntilExpiry, isDepleted, type PantryItem } from './pantry';
import { addQuantities, bounds, firstNumber, fromBounds, quantityText, type Bounds } from './quantity';
import type { Quantity } from './types';
import { amountInBase, findUnit, fromBase, unitKey } from './units';

export interface SubtractionModeAndDate {
	pantrySubtraction: PantrySubtraction;
	today: Date;
}

// A loose amount comes from a loose item. Sous never reduces it, so a shopping item with one stays on the list.
interface RequiredAmount {
	quantity: Quantity | null;
	isLoose: boolean;
}

// The amounts of one shopping item, or of one use of it, before Sous adds them up.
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

export interface UseAmounts extends ShoppingAmounts {
	date: string | null;
}

export interface UseAfterPantry extends Omit<AmountsAfterPantry, 'note'> {
	// The part that the pantry covers.
	atHome: Quantity[];
	optionalAtHome: Quantity[];
}

function isNotZero({ value }: Quantity): boolean {
	return bounds(value)?.[1] !== 0;
}

// A rest below a millionth of a base unit is float noise: 4.03 kg less 4030 g is zero.
const FLOAT_NOISE = 1e-6;

function minus(base: number, used: number, tolerance: number): number {
	const rest = base - used;
	return rest < tolerance ? 0 : rest;
}

function inUnit(base: number, unit: string | null): number {
	const definition = findUnit(unit);
	return definition ? fromBase(base, definition) : base;
}

interface Taken {
	toBuy: Quantity[];
	atHome: Quantity[];
	// The rest of the pantry amount in base units, after the low and the high end of each range.
	left: Bounds;
}

// Takes the quantities that convert to the pantry unit from the pantry. A pantry item without a quantity covers everything.
// A rest below `tolerance` base units counts as zero.
export function take(quantities: Quantity[], have: Quantity | null, left: Bounds, tolerance = FLOAT_NOISE): Taken {
	if (!have) return { toBuy: [], atHome: quantities, left };
	const taken: Taken = { toBuy: [], atHome: [], left };
	for (const quantity of quantities) {
		const range = bounds(quantity.value);
		if (!range || unitKey(quantity.unit) !== unitKey(have.unit)) {
			taken.toBuy.push(quantity);
			continue;
		}
		const withBase = (base: Bounds): Quantity => {
			return {
				...quantity,
				value: fromBounds([inUnit(base[0], quantity.unit), inUnit(base[1], quantity.unit)])
			};
		};
		const [low, high] = [amountInBase(range[0], quantity.unit), amountInBase(range[1], quantity.unit)];
		const [leftLow, leftHigh] = taken.left;
		const [buyLow, buyHigh] = [minus(low, leftLow, tolerance), minus(high, leftHigh, tolerance)];
		const [homeLow, homeHigh] = [low - buyLow, high - buyHigh];
		taken.toBuy.push(withBase([buyLow, buyHigh]));
		taken.atHome.push(withBase([Math.min(homeLow, homeHigh), Math.max(homeLow, homeHigh)]));
		taken.left = [minus(leftLow, low, tolerance), minus(leftHigh, high, tolerance)];
	}
	return {
		...taken,
		toBuy: taken.toBuy.filter((quantity) => isNotZero(quantity)),
		atHome: taken.atHome.filter((quantity) => isNotZero(quantity))
	};
}

interface PantryAmount {
	// Null for a pantry item without a quantity.
	have: Quantity | null;
	amount: number;
	left: Bounds;
}

// One pantry item without a quantity covers everything, so the other items do not matter then.
function totalOf(items: PantryItem[]): (Quantity | null)[] {
	return items.some(({ quantity }) => quantity === null) ? [null] : addQuantities(items.map(({ quantity }) => quantity));
}

function pantryAmountsOf(items: PantryItem[]): PantryAmount[] {
	return totalOf(items).map((have) => {
		// A pantry amount that is not a number reduces nothing.
		const amount = have ? amountInBase(firstNumber(have.value) ?? 0, have.unit) : 0;
		return { have, amount, left: [amount, amount] };
	});
}

function pantryNote(items: PantryItem[]): string | null {
	const [first, ...others] = items;
	if (!first) return null;
	// One item keeps the unit of the pantry file.
	const total = others.length === 0 ? [first.quantity] : totalOf(items);
	return total.map((quantity) => quantityText(quantity)).join(' + ') || 'in stock';
}

function isExpired(item: PantryItem, today: Date): boolean {
	return (daysUntilExpiry(item, today) ?? 0) < 0;
}

// The days from today come first, then the use without a date. A past day is over, so it gets only what is left.
function inPantryOrder<Use extends { date: string | null }>(uses: Use[], today: string): Use[] {
	const rank = ({ date }: Use): string => {
		if (date === null) return '1';
		return `${date >= today ? '0' : '2'} ${date}`;
	};
	return uses.toSorted((a, b) => rank(a).localeCompare(rank(b)));
}

// Splits the pantry quantity between the uses of one shopping item. The amounts to buy of the uses add up to the result of subtractPantry.
export function splitPantry(uses: UseAmounts[], items: PantryItem[], when: SubtractionModeAndDate): UseAfterPantry[] {
	const usable = when.pantrySubtraction === 'subtract' ? items.filter((item) => !isExpired(item, when.today) && !isDepleted(item)) : [];
	if (usable.length === 0) {
		return uses.map(({ required, optional }) => {
			const quantities = addQuantities(required.map(({ quantity }) => quantity));
			return { quantities, optionalQuantities: addQuantities(optional), atHome: [], optionalAtHome: [], isAtHome: false };
		});
	}
	const pantryAmounts = pantryAmountsOf(usable);
	const takeNext = (quantities: (Quantity | null)[]) => {
		// The uses before this one took all of the pantry amounts.
		const isUsedUp = pantryAmounts.every(({ amount, left }) => amount > 0 && left[1] === 0);
		let toBuy = addQuantities(quantities);
		const atHome: Quantity[] = [];
		for (const each of pantryAmounts) {
			const taken = take(toBuy, each.have, each.left);
			({ toBuy } = taken);
			each.left = taken.left;
			atHome.push(...taken.atHome);
		}
		return { toBuy, atHome, isUsedUp };
	};
	const ordered = inPantryOrder(uses, toIsoDate(when.today));
	const required = new Map(
		ordered.map((use) => [use, takeNext(use.required.filter(({ isLoose }) => !isLoose).map(({ quantity }) => quantity))])
	);
	// The optional amounts get what the high end of the required amounts leaves.
	for (const each of pantryAmounts) each.left = [each.left[1], each.left[1]];
	const optional = new Map(ordered.map((use) => [use, takeNext(use.optional)]));
	return uses.map((use) => {
		const { toBuy, atHome, isUsedUp } = defined(required.get(use));
		const { toBuy: optionalQuantities, atHome: optionalAtHome, isUsedUp: isUsedUpForOptional } = defined(optional.get(use));
		const loose = use.required.filter(({ isLoose }) => isLoose).map(({ quantity }) => quantity);
		const hasLoose = loose.length > 0;
		const quantities = hasLoose ? addQuantities([...toBuy, ...loose]) : toBuy;
		const isNoneLeft = use.required.length > 0 ? isUsedUp : isUsedUpForOptional;
		const isAtHome = !hasLoose && !isNoneLeft && quantities.length === 0 && optionalQuantities.length === 0;
		return { quantities, optionalQuantities, atHome, optionalAtHome, isAtHome };
	});
}

export function subtractPantry(amounts: ShoppingAmounts, items: PantryItem[], when: SubtractionModeAndDate): AmountsAfterPantry {
	const [total] = splitPantry([{ ...amounts, date: null }], items, when);
	const { quantities, optionalQuantities, isAtHome } = defined(total);
	const unexpired = when.pantrySubtraction === 'subtract' ? items.filter((item) => !isExpired(item, when.today)) : items;
	const isAllExpired = items.length > 0 && unexpired.length === 0;
	return { quantities, optionalQuantities, isAtHome, note: isAllExpired ? 'expired' : pantryNote(unexpired) };
}
