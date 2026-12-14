import {
	DEFAULT_HOUSEHOLD_SETTINGS,
	parseHouseholdSettings,
	serializeHouseholdSettings,
	type HouseholdSettings,
	type PantrySubtraction
} from '../../cooklang/household';
import type { Author } from '../git';
import { HOUSEHOLD_SETTINGS_FILE } from '../paths';
import { StoreError, type RecipeStore } from '../store';

function firstLine(error: unknown): string {
	return (error instanceof Error ? error.message : String(error)).split('\n', 1)[0];
}

export async function readHouseholdSettings(store: RecipeStore): Promise<{ settings: HouseholdSettings; error: string | null }> {
	try {
		return { settings: parseHouseholdSettings(await store.readData(HOUSEHOLD_SETTINGS_FILE)), error: null };
	} catch (error) {
		return {
			settings: { ...DEFAULT_HOUSEHOLD_SETTINGS },
			error: `${HOUSEHOLD_SETTINGS_FILE} cannot be read, so pantry subtraction is off: ${firstLine(error)}`
		};
	}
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
