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
const KEYS = {
	pantrySubtraction: PANTRY_SUBTRACTION_KEY,
	supermarkets: SUPERMARKETS_KEY,
	preferOrganic: PREFER_ORGANIC_KEY
} as const satisfies Record<keyof HouseholdSettings, string>;

function isPantrySubtraction(value: unknown): value is PantrySubtraction {
	return (PANTRY_SUBTRACTION_MODES as readonly unknown[]).includes(value);
}

function supermarketsFrom(value: unknown): SupermarketId[] | null {
	return Array.isArray(value) && value.every((id) => isSupermarketId(id)) ? SUPERMARKETS.filter((id) => value.includes(id)) : null;
}

interface ParsedHouseholdSettings {
	settings: HouseholdSettings;
	// Why Sous uses the default for a setting, one text for each wrong value.
	problems: ReadonlyMap<keyof HouseholdSettings, string>;
}

// Throws if the text is not TOML.
export function parseHouseholdSettings(text: string): ParsedHouseholdSettings {
	const data = parseToml(text);
	const pantrySubtraction = data[PANTRY_SUBTRACTION_KEY] ?? DEFAULT_HOUSEHOLD_SETTINGS.pantrySubtraction;
	const supermarkets = data[SUPERMARKETS_KEY] ?? DEFAULT_HOUSEHOLD_SETTINGS.supermarkets;
	const preferOrganic = data[PREFER_ORGANIC_KEY] ?? DEFAULT_HOUSEHOLD_SETTINGS.preferOrganic;
	const problems = new Map<keyof HouseholdSettings, string>();
	// `result` is null for a wrong value.
	const setting = <K extends keyof HouseholdSettings>(
		name: K,
		value: unknown,
		result: HouseholdSettings[K] | null,
		rule: string
	): HouseholdSettings[K] => {
		if (result !== null) return result;
		problems.set(name, `${KEYS[name]} is ${JSON.stringify(value)}, but it must be ${rule}`);
		return DEFAULT_HOUSEHOLD_SETTINGS[name];
	};
	const names = SUPERMARKETS.map((id) => JSON.stringify(id)).join(', ');
	const settings: HouseholdSettings = {
		pantrySubtraction: setting(
			'pantrySubtraction',
			pantrySubtraction,
			isPantrySubtraction(pantrySubtraction) ? pantrySubtraction : null,
			'"show" or "subtract"'
		),
		supermarkets: setting('supermarkets', supermarkets, supermarketsFrom(supermarkets), `a list of these names: ${names}`),
		preferOrganic: setting('preferOrganic', preferOrganic, typeof preferOrganic === 'boolean' ? preferOrganic : null, 'true or false')
	};
	return { settings, problems };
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
