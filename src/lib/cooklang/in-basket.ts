import { normalizeName } from './aisle';
import { groupsOf } from './defined';
import { take } from './pantry-subtraction';
import { addQuantities, bounds, quantityToCooklang, type Bounds } from './quantity';
import { braces, splitNameQuantity } from './shopping';
import type { BasketAmount } from './shopping-view';
import type { Quantity } from './types';
import { amountInBase, unitKey } from './units';

// Null is an item without an amount.
type Amounts = (Quantity | null)[];

interface SupermarketAmounts {
	inBasket: Amounts;
	arrived: Amounts;
}

// By normalized ingredient name, then by the id of the supermarket.
export type InBasketLog = Map<string, Map<string, SupermarketAmounts>>;

interface LogLine {
	sign: string;
	supermarket: string;
	key: string;
	quantity: Quantity | null;
}

function logLine(line: string): LogLine | null {
	const { sign, supermarket, item } = groupsOf(/^(?<sign>[+\-=])\s+(?<supermarket>\S+)\s+(?<item>\S.*)$/v.exec(line.trim()));
	if (sign === undefined || supermarket === undefined || item === undefined) return null;
	const { name, quantity } = splitNameQuantity(item);
	return { sign, supermarket, key: normalizeName(name), quantity };
}

// Sous appends to the log. For the name at that supermarket, `+` adds an amount, `=` says that each earlier amount arrived,
// and `-` ends each earlier line.
export function parseInBasket(text: string): InBasketLog {
	const log: InBasketLog = new Map();
	for (const line of text.split(/\r?\n/v)) {
		const read = logLine(line);
		if (!read) continue;
		const { sign, supermarket, key, quantity } = read;
		const bySupermarket = log.get(key) ?? new Map<string, SupermarketAmounts>();
		log.set(key, bySupermarket);
		const { inBasket, arrived } = bySupermarket.get(supermarket) ?? { inBasket: [], arrived: [] };
		if (sign === '+') bySupermarket.set(supermarket, { inBasket: [...inBasket, quantity], arrived });
		else if (sign === '=') bySupermarket.set(supermarket, { inBasket: [], arrived: [...arrived, ...inBasket] });
		else bySupermarket.delete(supermarket);
	}
	return log;
}

// Keeps the lines of the given normalized names.
export function compactInBasket(text: string, names: Iterable<string>): string {
	const keep = new Set(names);
	const lines = text.split(/\r?\n/v).filter((line) => keep.has(logLine(line)?.key ?? ''));
	return lines.map((line) => `${line}\n`).join('');
}

export function addedLine(supermarket: string, name: string, quantity: Quantity | null): string {
	return `+ ${supermarket} ${name.trim()}${braces(quantity)}\n`;
}

export function putBackLine(supermarket: string, name: string): string {
	return `- ${supermarket} ${name.trim()}\n`;
}

export function arrivedLine(supermarket: string, name: string): string {
	return `= ${supermarket} ${name}\n`;
}

export interface InBasket {
	// The sum for each supermarket, without the amounts that arrived.
	amounts: BasketAmount[];
	// Each amount as the log has it, in basket or arrived. Both are no longer left to buy.
	quantities: Amounts;
}

export function inBasketUnder(log: InBasketLog, names: string[]): InBasket {
	const bySupermarket = new Map<string, Amounts>();
	const entries = names.flatMap((name) => [...(log.get(name) ?? [])]);
	for (const [supermarket, { inBasket }] of entries) {
		if (inBasket.length > 0) bySupermarket.set(supermarket, [...(bySupermarket.get(supermarket) ?? []), ...inBasket]);
	}
	return {
		amounts: Array.from(bySupermarket, ([supermarket, quantities]) => ({ supermarket, quantities: addQuantities(quantities) })),
		quantities: entries.flatMap(([, { inBasket, arrived }]) => [...inBasket, ...arrived])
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
export function basketCover(inBasket: Amounts): (needed: Quantity[]) => Covered {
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
