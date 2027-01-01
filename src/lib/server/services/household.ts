import {
	DEFAULT_HOUSEHOLD_SETTINGS,
	parseHouseholdSettings,
	serializeHouseholdSettings,
	type HouseholdSettings,
	type PantrySubtraction
} from '../../cooklang/household';
import { errorMessage, firstLine } from '../errors';
import type { Author } from '../git';
import { HOUSEHOLD_SETTINGS_FILE } from '../paths';
import { StoreError, type DataEdit, type RecipeStore } from '../store';

interface HouseholdSettingsView {
	settings: HouseholdSettings;
	error: string | null;
}

function wrongValueText(problems: string[]): string {
	return `${HOUSEHOLD_SETTINGS_FILE} has a wrong value: ${problems.join('; ')}.`;
}

function errorFor(problems: string[]): string | null {
	return problems.length > 0 ? `${wrongValueText(problems)} Sous uses the default instead.` : null;
}

// Reads config/sous.toml. The shopping list reads the file in its own transaction.
// With `only`, a wrong value of a different setting is not an error.
export async function householdSettingsFrom(
	{ read }: Pick<DataEdit, 'read'>,
	only?: keyof HouseholdSettings
): Promise<HouseholdSettingsView> {
	let text: string;
	try {
		text = await read(HOUSEHOLD_SETTINGS_FILE);
	} catch (error) {
		return { settings: { ...DEFAULT_HOUSEHOLD_SETTINGS }, error: `All household settings are off: ${errorMessage(error)}` };
	}
	try {
		const { settings, problems } = parseHouseholdSettings(text);
		const relevant = [...problems].filter(([name]) => only === undefined || name === only);
		return { settings, error: errorFor(relevant.map(([, problem]) => problem)) };
	} catch (error) {
		return {
			settings: { ...DEFAULT_HOUSEHOLD_SETTINGS },
			error: `${HOUSEHOLD_SETTINGS_FILE} cannot be read, so all household settings are off: ${firstLine(error)}`
		};
	}
}

export function readHouseholdSettings(store: RecipeStore, only?: keyof HouseholdSettings): Promise<HouseholdSettingsView> {
	return householdSettingsFrom({ read: (file) => store.readData(file) }, only);
}

function requireNoProblems(problems: string[]): void {
	if (problems.length > 0) throw new StoreError(`${wrongValueText(problems)} Fix the file in git first.`, 409);
}

// `change` gets the settings of the file. A change can replace a wrong value of its own key only, unless the change needs that value.
export async function changeHouseholdSettings(
	store: RecipeStore,
	author: Author,
	change: (current: HouseholdSettings) => Partial<HouseholdSettings>,
	message: string,
	needs?: keyof HouseholdSettings
): Promise<void> {
	await store.update(
		author,
		async (tx) => {
			const current = await tx.read(HOUSEHOLD_SETTINGS_FILE);
			let before: ReturnType<typeof parseHouseholdSettings>;
			try {
				before = parseHouseholdSettings(current);
			} catch (error) {
				throw new StoreError(`${HOUSEHOLD_SETTINGS_FILE} cannot be read: ${firstLine(error)}. Fix the file in git first.`, 409);
			}
			const needed = needs === undefined ? undefined : before.problems.get(needs);
			requireNoProblems(needed === undefined ? [] : [needed]);
			const text = serializeHouseholdSettings(change(before.settings), current);
			requireNoProblems(parseHouseholdSettings(text).problems.values().toArray());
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
