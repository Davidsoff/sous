import {
	DEFAULT_HOUSEHOLD_SETTINGS,
	parseHouseholdSettings,
	serializeHouseholdSettings,
	type HouseholdSettings,
	type PantrySubtraction
} from '../../cooklang/household';
import { errorMessage } from '../errors';
import type { Author } from '../git';
import { HOUSEHOLD_SETTINGS_FILE } from '../paths';
import { StoreError, type RecipeStore } from '../store';

function firstLine(error: unknown): string {
	// A split with a limit of 1 always gives one string.
	const [line] = errorMessage(error).split('\n', 1) as [string];
	return line;
}

interface HouseholdSettingsView {
	settings: HouseholdSettings;
	error: string | null;
}

// Reads the text of config/sous.toml. The shopping list reads the file in its own transaction.
export function householdSettingsFrom(text: string): HouseholdSettingsView {
	try {
		return { settings: parseHouseholdSettings(text), error: null };
	} catch (error) {
		return {
			settings: { ...DEFAULT_HOUSEHOLD_SETTINGS },
			error: `${HOUSEHOLD_SETTINGS_FILE} cannot be read, so pantry subtraction is off: ${firstLine(error)}`
		};
	}
}

export async function readHouseholdSettings(store: RecipeStore): Promise<HouseholdSettingsView> {
	return householdSettingsFrom(await store.readData(HOUSEHOLD_SETTINGS_FILE));
}

export async function setPantrySubtraction(store: RecipeStore, author: Author, mode: PantrySubtraction): Promise<void> {
	await store.update(
		author,
		async (tx) => {
			const current = await tx.read(HOUSEHOLD_SETTINGS_FILE);
			let text: string;
			try {
				text = serializeHouseholdSettings({ pantrySubtraction: mode }, current);
			} catch (error) {
				throw new StoreError(`${HOUSEHOLD_SETTINGS_FILE} is not valid TOML: ${firstLine(error)}. Fix the file in git first.`, 409);
			}
			await tx.write(HOUSEHOLD_SETTINGS_FILE, text, `Turn ${mode === 'subtract' ? 'on' : 'off'} pantry subtraction`);
		},
		'now'
	);
}
