import { groupsOf } from './defined';
import { bounds } from './quantity';
import type { ShoppingItem } from './shopping-view';
import { findUnit, toBase } from './units';

// The limits of a pack count in a review.
export const MIN_PACK_COUNT = 1;
export const MAX_PACK_COUNT = 99;

type AmountsToBuy = Pick<ShoppingItem, 'quantities' | 'optionalQuantities'>;
type Measure = 'mass' | 'volume' | 'pieces';

const APPROXIMATE_RE = /^ca\.?\s*/iv;
const PACK_SIZE_RE = /^(?:(?<packs>\d+)\s*[x×]\s*)?(?<amount>\d+(?:[,.]\d+)?)\s*(?<unit>[a-z]+)$/iv;
const PIECE_UNITS = new Set(['stuk', 'stuks', 'st', 'piece', 'pieces']);
// 3 x 0.33 kg is a little more than 990 g in floating point.
const ROUNDING_ERROR = 1e-6;

function measureOf(unit: string | null): { measure: Measure; base: number } | null {
	if (unit === null || PIECE_UNITS.has(unit.toLowerCase())) return { measure: 'pieces', base: 1 };
	const definition = findUnit(unit);
	return definition?.dimension === 'mass' || definition?.dimension === 'volume'
		? { measure: definition.dimension, base: toBase(1, definition) }
		: null;
}

// The texts of the supermarkets: "500 g", "ca. 150 g", "3 x 200 ml", "6 stuks" and "per stuk".
function parsePackSize(text: string): { measure: Measure; contents: number } | null {
	const size = text
		.trim()
		.replace(/^per stuk$/iv, '1 stuk')
		.replace(APPROXIMATE_RE, '');
	const { packs = '1', amount = '0', unit = '' } = groupsOf(PACK_SIZE_RE.exec(size));
	const unitSize = measureOf(unit);
	if (!unitSize) return null;
	const contents = Number(packs) * Number(amount.replace(',', '.')) * unitSize.base;
	return contents > 0 ? { measure: unitSize.measure, contents } : null;
}

// Items that need the same product share one count. Null when the pack size does not compare with each needed amount,
// or when an item has no amount.
export function calculatePackCount(packSize: string | null, items: AmountsToBuy[]): number | null {
	const pack = packSize === null ? null : parsePackSize(packSize);
	if (!pack) return null;
	let sum = 0;
	for (const { quantities, optionalQuantities } of items) {
		const needed = [...quantities, ...optionalQuantities];
		if (needed.length === 0) return null;
		for (const { value, unit } of needed) {
			const range = bounds(value);
			const size = measureOf(unit);
			if (!range || size?.measure !== pack.measure) return null;
			sum += Math.max(...range) * size.base;
		}
	}
	return Math.min(MAX_PACK_COUNT, Math.max(MIN_PACK_COUNT, Math.ceil(sum / pack.contents - ROUNDING_ERROR)));
}
