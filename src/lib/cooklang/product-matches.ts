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

export interface ProductMatch {
	product: Product;
	// The product comes from a pasted address that the product file did not have, so Sous cannot know that it is gone.
	isFromAddress: boolean;
}

// A mark can stand without a match, or next to the match that comes back without the mark.
interface Entry {
	match: ProductMatch | null;
	neverHere: boolean;
}

function matchFrom(match: unknown, ingredient: string, supermarket: SupermarketId): Entry {
	const {
		id,
		name,
		pack_size: packSize = null,
		never_here: neverHere = false,
		from_address: isFromAddress = false
	} = isTable(match) ? match : {};
	if (neverHere === true && id === undefined && name === undefined) return { match: null, neverHere };
	if (
		typeof id !== 'string' ||
		typeof name !== 'string' ||
		typeof neverHere !== 'boolean' ||
		typeof isFromAddress !== 'boolean' ||
		(packSize !== null && typeof packSize !== 'string')
	) {
		throw new Error(
			`the product match of "${ingredient}" at "${supermarket}" must have an "id" and a "name" as text, a "pack_size" as text or none, and "never_here" and "from_address" as true, false or none. Only a match with "never_here = true" can be without "id" and "name"`
		);
	}
	return { match: { product: { id, name, packSize }, isFromAddress }, neverHere };
}

// The matches and marks of one supermarket by normalized ingredient name.
export type ProductMatches = ReadonlyMap<string, Entry>;

export function parseProductMatches(text: string, supermarket: SupermarketId): ProductMatches {
	const matches = Object.entries(matchesOf(parseToml(text), supermarket));
	return new Map(matches.map(([ingredient, match]) => [normalizeName(ingredient), matchFrom(match, ingredient, supermarket)]));
}

// `names` has the common name first and then the synonyms.
export function findProductMatch(matches: ProductMatches, names: readonly string[]): ProductMatch | null {
	return names.map((name) => matches.get(normalizeName(name))?.match).find(Boolean) ?? null;
}

export function isNeverHere(matches: ProductMatches, names: readonly string[]): boolean {
	return names.some((name) => matches.get(normalizeName(name))?.neverHere);
}

// Keeps the matches that `change` does not touch. Throws if a match in the file is wrong.
function changeMatches(current: string, supermarket: SupermarketId, change: (matches: Map<string, Table>) => void): string {
	parseProductMatches(current, supermarket);
	const data = parseToml(current);
	const matches = new Map(Object.entries(matchesOf(data, supermarket) as Record<string, Table>));
	change(matches);
	return stringifyToml({ ...data, [supermarket]: Object.fromEntries(matches) });
}

// Keeps the other keys of the match, also those that this version of Sous does not know.
function setKeys(matches: Map<string, Table>, ingredient: string, keys: Table): void {
	const key =
		matches
			.keys()
			.toArray()
			.findLast((name) => normalizeName(name) === normalizeName(ingredient)) ?? ingredient;
	matches.set(key, { ...matches.get(key), ...keys });
}

export function serializeProductMatch(
	current: string,
	supermarket: SupermarketId,
	ingredient: string,
	{ product, isFromAddress }: ProductMatch
): string {
	return changeMatches(current, supermarket, (matches) => {
		// smol-toml writes no line for a key that is undefined.
		setKeys(matches, ingredient, {
			id: product.id,
			name: product.name,
			pack_size: product.packSize ?? undefined,
			from_address: isFromAddress || undefined
		});
	});
}

export function addNeverHere(current: string, supermarket: SupermarketId, ingredient: string): string {
	return changeMatches(current, supermarket, (matches) => {
		setKeys(matches, ingredient, { never_here: true });
	});
}

// Removes the mark under each of the names, because one mark is enough to deselect the ingredient.
export function removeNeverHere(current: string, supermarket: SupermarketId, names: readonly string[]): string {
	const normalized = new Set(names.map((name) => normalizeName(name)));
	return changeMatches(current, supermarket, (matches) => {
		for (const [name, match] of matches) {
			if (!normalized.has(normalizeName(name))) continue;
			if (match['id'] === undefined) matches.delete(name);
			else matches.set(name, { ...match, never_here: undefined });
		}
	});
}
