import {
	DEFAULT_HOUSEHOLD_SETTINGS,
	parseHouseholdSettings,
	serializeHouseholdSettings,
	type HouseholdSettings,
	type PantrySubtraction
} from '../../cooklang/household';
import { firstLine } from '../errors';
import type { Author } from '../git';
import { HOUSEHOLD_SETTINGS_FILE } from '../paths';
import { StoreError, type RecipeStore } from '../store';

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
			error: `${HOUSEHOLD_SETTINGS_FILE} cannot be read, so all household settings are off: ${firstLine(error)}`
		};
	}
}

export async function readHouseholdSettings(store: RecipeStore): Promise<HouseholdSettingsView> {
	return householdSettingsFrom(await store.readData(HOUSEHOLD_SETTINGS_FILE));
}

// `change` gets the text of the file. A change can replace a wrong value of its own key only.
export async function changeHouseholdSettings(
	store: RecipeStore,
	author: Author,
	change: (current: string) => Partial<HouseholdSettings>,
	message: string
): Promise<void> {
	await store.update(
		author,
		async (tx) => {
			const current = await tx.read(HOUSEHOLD_SETTINGS_FILE);
			let text: string;
			try {
				text = serializeHouseholdSettings(change(current), current);
				parseHouseholdSettings(text);
			} catch (error) {
				throw new StoreError(`${HOUSEHOLD_SETTINGS_FILE} cannot be read: ${firstLine(error)}. Fix the file in git first.`, 409);
			}
			await tx.write(HOUSEHOLD_SETTINGS_FILE, text, message);
		},
		'now'
	);
}

export async function setPantrySubtraction(store: RecipeStore, author: Author, mode: PantrySubtraction): Promise<void> {
	const message = `Turn ${mode === 'subtract' ? 'on' : 'off'} pantry subtraction`;
	await changeHouseholdSettings(store, author, () => ({ pantrySubtraction: mode }), message);
}

export async function setPreferOrganic(store: RecipeStore, author: Author, isOn: boolean): Promise<void> {
	await changeHouseholdSettings(store, author, () => ({ preferOrganic: isOn }), `Turn ${isOn ? 'on' : 'off'} organic products first`);
}
