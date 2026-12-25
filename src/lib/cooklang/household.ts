import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import { isSupermarketId, SUPERMARKETS, type SupermarketId } from './supermarket';

export const PANTRY_SUBTRACTION_MODES = ['show', 'subtract'] as const;
export type PantrySubtraction = (typeof PANTRY_SUBTRACTION_MODES)[number];

export interface HouseholdSettings {
	pantrySubtraction: PantrySubtraction;
	// The supermarkets that are on.
	supermarkets: readonly SupermarketId[];
	// Organic products come first in the proposals for a new product match.
	preferOrganic: boolean;
}

export const DEFAULT_HOUSEHOLD_SETTINGS: Readonly<HouseholdSettings> = {
	pantrySubtraction: 'show',
	supermarkets: [],
	preferOrganic: false
};

const PANTRY_SUBTRACTION_KEY = 'pantry_subtraction';
const SUPERMARKETS_KEY = 'supermarkets';
const PREFER_ORGANIC_KEY = 'prefer_organic';

function wrongValue(key: string, value: unknown, rule: string): Error {
	return new Error(`${key} is ${JSON.stringify(value)}, but it must be ${rule}`);
}

function isPantrySubtraction(value: unknown): value is PantrySubtraction {
	return (PANTRY_SUBTRACTION_MODES as readonly unknown[]).includes(value);
}

function pantrySubtractionFrom(value: unknown): PantrySubtraction {
	if (!isPantrySubtraction(value)) throw wrongValue(PANTRY_SUBTRACTION_KEY, value, '"show" or "subtract"');
	return value;
}

function supermarketsFrom(value: unknown): SupermarketId[] {
	if (!Array.isArray(value) || value.some((id) => !isSupermarketId(id))) {
		const names = SUPERMARKETS.map((id) => JSON.stringify(id)).join(', ');
		throw wrongValue(SUPERMARKETS_KEY, value, `a list of these names: ${names}`);
	}
	return SUPERMARKETS.filter((id) => value.includes(id));
}

function isOnFrom(key: string, value: unknown): boolean {
	if (typeof value !== 'boolean') throw wrongValue(key, value, 'true or false');
	return value;
}

export function parseHouseholdSettings(text: string): HouseholdSettings {
	const data = parseToml(text);
	return {
		pantrySubtraction: pantrySubtractionFrom(data[PANTRY_SUBTRACTION_KEY] ?? DEFAULT_HOUSEHOLD_SETTINGS.pantrySubtraction),
		supermarkets: supermarketsFrom(data[SUPERMARKETS_KEY] ?? DEFAULT_HOUSEHOLD_SETTINGS.supermarkets),
		preferOrganic: isOnFrom(PREFER_ORGANIC_KEY, data[PREFER_ORGANIC_KEY] ?? DEFAULT_HOUSEHOLD_SETTINGS.preferOrganic)
	};
}

// Keeps the keys that did not change, also the keys that this version of Sous does not know.
export function serializeHouseholdSettings(change: Partial<HouseholdSettings>, current: string): string {
	const data: Record<string, unknown> = parseToml(current);
	if (change.pantrySubtraction) data[PANTRY_SUBTRACTION_KEY] = change.pantrySubtraction;
	// smol-toml writes no line for a key that is undefined.
	if (change.supermarkets) data[SUPERMARKETS_KEY] = change.supermarkets.length > 0 ? change.supermarkets : undefined;
	if (change.preferOrganic !== undefined) data[PREFER_ORGANIC_KEY] = change.preferOrganic;
	return stringifyToml(data);
}
