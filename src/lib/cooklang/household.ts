import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';

export const PANTRY_SUBTRACTION_MODES = ['show', 'subtract'] as const;
export type PantrySubtraction = (typeof PANTRY_SUBTRACTION_MODES)[number];

export interface HouseholdSettings {
	pantrySubtraction: PantrySubtraction;
}

export const DEFAULT_HOUSEHOLD_SETTINGS: Readonly<HouseholdSettings> = { pantrySubtraction: 'show' };

const PANTRY_SUBTRACTION_KEY = 'pantry_subtraction';

function isPantrySubtraction(value: unknown): value is PantrySubtraction {
	return (PANTRY_SUBTRACTION_MODES as readonly unknown[]).includes(value);
}

export function parseHouseholdSettings(text: string): HouseholdSettings {
	const mode = parseToml(text)[PANTRY_SUBTRACTION_KEY] ?? DEFAULT_HOUSEHOLD_SETTINGS.pantrySubtraction;
	if (!isPantrySubtraction(mode)) {
		throw new Error(`${PANTRY_SUBTRACTION_KEY} is ${JSON.stringify(mode)}, but it must be "show" or "subtract"`);
	}
	return { pantrySubtraction: mode };
}

// Keeps the keys that this version of Sous does not know.
export function serializeHouseholdSettings(settings: HouseholdSettings, current = ''): string {
	const data = parseToml(current);
	data[PANTRY_SUBTRACTION_KEY] = settings.pantrySubtraction;
	return stringifyToml(data);
}
