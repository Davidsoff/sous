import { normalizeName } from './aisle';
import { groupsOf } from './defined';
import { take } from './pantry-subtraction';
import { addQuantities, bounds, quantityToCooklang, type Bounds } from './quantity';
import { braces, splitNameQuantity } from './shopping';
import type { BasketAmount } from './shopping-view';
import type { Quantity } from './types';
import { amountInBase, unitKey } from './units';

// The amounts in basket: by normalized ingredient name, then by the id of the supermarket. Null is an item without an amount.
export type InBasketLog = Map<string, Map<string, (Quantity | null)[]>>;

// Sous appends to the log. `+` adds an amount, and `-` ends each earlier `+` of the name at that supermarket.
export function parseInBasket(text: string): InBasketLog {
	const log: InBasketLog = new Map();
	for (const line of text.split(/\r?\n/v)) {
		const { sign, supermarket, item } = groupsOf(/^(?<sign>[+\-])\s+(?<supermarket>\S+)\s+(?<item>\S.*)$/v.exec(line.trim()));
		if (supermarket === undefined || item === undefined) continue;
		const { name, quantity } = splitNameQuantity(item);
		const key = normalizeName(name);
		const amounts = log.get(key) ?? new Map<string, (Quantity | null)[]>();
		log.set(key, amounts);
		if (sign === '+') amounts.set(supermarket, [...(amounts.get(supermarket) ?? []), quantity]);
		else amounts.delete(supermarket);
	}
	return log;
}

export function addedLine(supermarket: string, name: string, quantity: Quantity | null): string {
	return `+ ${supermarket} ${name.trim()}${braces(quantity)}\n`;
}

export function putBackLine(supermarket: string, name: string): string {
	return `- ${supermarket} ${name.trim()}\n`;
}

export interface InBasket {
	// The sum for each supermarket.
	amounts: BasketAmount[];
	// Each amount as the log has it.
	quantities: (Quantity | null)[];
}

export function inBasketUnder(log: InBasketLog, names: string[]): InBasket {
	const bySupermarket = new Map<string, (Quantity | null)[]>();
	const entries = names.flatMap((name) => [...(log.get(name) ?? [])]);
	for (const [supermarket, quantities] of entries) {
		bySupermarket.set(supermarket, [...(bySupermarket.get(supermarket) ?? []), ...quantities]);
	}
	return {
		amounts: Array.from(bySupermarket, ([supermarket, quantities]) => ({ supermarket, quantities: addQuantities(quantities) })),
		quantities: bySupermarket.values().toArray().flat()
	};
}

interface Covered {
	missing: Quantity[];
	covered: Quantity[];
}

// Cooklang text rounds each amount to 3 decimals. A smaller rest is not a missing amount.
const ROUNDING = 0.001;

// Gives a function that takes amounts from `inBasket`. Each call gets what the calls before it left.
// The high end of a range counts, because the pack count uses it too.
export function basketCover(inBasket: (Quantity | null)[]): (needed: Quantity[]) => Covered {
	const texts = new Set<string>();
	const stocks = new Map<string, { have: Quantity; left: Bounds; tolerance: number }>();
	for (const quantity of inBasket) {
		if (!quantity) continue;
		const range = bounds(quantity.value);
		if (!range) {
			texts.add(quantityToCooklang(quantity));
			continue;
		}
		const key = unitKey(quantity.unit);
		const stock = stocks.get(key) ?? { have: quantity, left: [0, 0], tolerance: 0 };
		const total = stock.left[1] + amountInBase(range[1], quantity.unit);
		stocks.set(key, { ...stock, left: [total, total], tolerance: stock.tolerance + amountInBase(ROUNDING, quantity.unit) });
	}
	// "some" compares only with "some".
	const isSameText = (quantity: Quantity) => texts.has(quantityToCooklang(quantity));
	return (needed) => {
		const covered = needed.filter((quantity) => isSameText(quantity));
		let missing = needed.filter((quantity) => !isSameText(quantity));
		for (const stock of stocks.values()) {
			const taken = take(missing, stock.have, stock.left, stock.tolerance);
			missing = taken.toBuy;
			covered.push(...taken.atHome);
			stock.left = taken.left;
		}
		return { missing, covered };
	};
}
