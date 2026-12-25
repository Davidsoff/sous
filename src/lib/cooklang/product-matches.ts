import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import { normalizeName } from './aisle';
import type { Product, SupermarketId } from './supermarket';

// config/product-matches.toml has one table for each match: [<supermarket id>.<ingredient name>].
type Table = Record<string, unknown>;

function isTable(value: unknown): value is Table {
	return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

function matchesOf(data: Table, supermarket: SupermarketId): Table {
	const matches = data[supermarket] ?? {};
	if (!isTable(matches)) throw new Error(`"${supermarket}" must be a table of product matches`);
	return matches;
}

function productFrom(match: unknown, ingredient: string, supermarket: SupermarketId): Product {
	const { id, name, pack_size: packSize = null } = isTable(match) ? match : {};
	if (typeof id !== 'string' || typeof name !== 'string' || (packSize !== null && typeof packSize !== 'string')) {
		throw new Error(
			`the product match of "${ingredient}" at "${supermarket}" must have an "id" and a "name" as text, and a "pack_size" as text or none`
		);
	}
	return { id, name, packSize };
}

// The products of one supermarket by normalized ingredient name.
export type ProductMatches = ReadonlyMap<string, Product>;

export function parseProductMatches(text: string, supermarket: SupermarketId): ProductMatches {
	const matches = Object.entries(matchesOf(parseToml(text), supermarket));
	return new Map(matches.map(([ingredient, match]) => [normalizeName(ingredient), productFrom(match, ingredient, supermarket)]));
}

// `names` has the common name first and then the synonyms.
export function findProductMatch(matches: ProductMatches, names: readonly string[]): Product | null {
	return names.map((name) => matches.get(normalizeName(name))).find(Boolean) ?? null;
}

// Keeps the other matches, and the keys of this match that this version of Sous does not know. Throws if a match in the file is wrong.
export function serializeProductMatch(current: string, supermarket: SupermarketId, ingredient: string, product: Product): string {
	parseProductMatches(current, supermarket);
	const data = parseToml(current);
	const matches = new Map(Object.entries(matchesOf(data, supermarket) as Record<string, Table>));
	const key =
		matches
			.keys()
			.toArray()
			.findLast((name) => normalizeName(name) === normalizeName(ingredient)) ?? ingredient;
	// smol-toml writes no line for a key that is undefined.
	const fields = { id: product.id, name: product.name, pack_size: product.packSize ?? undefined };
	matches.set(key, { ...matches.get(key), ...fields });
	return stringifyToml({ ...data, [supermarket]: Object.fromEntries(matches) });
}
