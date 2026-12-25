import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import { isSupermarketId, SUPERMARKETS, type SupermarketId } from './supermarket';

export const PANTRY_SUBTRACTION_MODES = ['show', 'subtract'] as const;
export type PantrySubtraction = (typeof PANTRY_SUBTRACTION_MODES)[number];

export interface HouseholdSettings {
	pantrySubtraction: PantrySubtraction;
	// The supermarkets that are on.
	supermarkets: readonly SupermarketId[];
}

export const DEFAULT_HOUSEHOLD_SETTINGS: Readonly<HouseholdSettings> = { pantrySubtraction: 'show', supermarkets: [] };

const PANTRY_SUBTRACTION_KEY = 'pantry_subtraction';
const SUPERMARKETS_KEY = 'supermarkets';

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

export function parseHouseholdSettings(text: string): HouseholdSettings {
	const data = parseToml(text);
	return {
		pantrySubtraction: pantrySubtractionFrom(data[PANTRY_SUBTRACTION_KEY] ?? DEFAULT_HOUSEHOLD_SETTINGS.pantrySubtraction),
		supermarkets: supermarketsFrom(data[SUPERMARKETS_KEY] ?? DEFAULT_HOUSEHOLD_SETTINGS.supermarkets)
	};
}

// Keeps the keys that did not change, also the keys that this version of Sous does not know.
export function serializeHouseholdSettings(change: Partial<HouseholdSettings>, current: string): string {
	const data: Record<string, unknown> = parseToml(current);
	if (change.pantrySubtraction) data[PANTRY_SUBTRACTION_KEY] = change.pantrySubtraction;
	// smol-toml writes no line for a key that is undefined.
	if (change.supermarkets) data[SUPERMARKETS_KEY] = change.supermarkets.length > 0 ? change.supermarkets : undefined;
	return stringifyToml(data);
}
