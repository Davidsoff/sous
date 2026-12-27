import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RecipeStore } from '../store';
import { alice, directoryOf, git } from '../test-helpers';
import { readHouseholdSettings, setPantrySubtraction, setPreferOrganic } from './household';
import { seededStore } from './test-store';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function setup(files: Record<string, string> = {}): Promise<RecipeStore> {
	const seeded = await seededStore({ 'Soup.cook': 'Boil @water.\n', ...files });
	cleanups.push(seeded.cleanup);
	return seeded.store;
}

describe('household settings service', () => {
	it('gives the default for each wrong value only and names its key, and each default when the file is not TOML', async () => {
		const subtract = await setup({ 'config/sous.toml': 'pantry_subtraction = "subtract"\n' });
		expect(await readHouseholdSettings(subtract)).toEqual({
			settings: { pantrySubtraction: 'subtract', supermarkets: [], preferOrganic: false },
			error: null
		});
		const store = await setup({ 'config/sous.toml': 'pantry_subtraction = "hide"\nsupermarkets = ["picnic"]\nprefer_organic = 1\n' });
		expect(await readHouseholdSettings(store)).toEqual({
			settings: { pantrySubtraction: 'show', supermarkets: ['picnic'], preferOrganic: false },
			error:
				'config/sous.toml has a wrong value: pantry_subtraction is "hide", but it must be "show" or "subtract"; prefer_organic is 1, but it must be true or false. Sous uses the default instead.'
		});
		const broken = await setup({ 'config/sous.toml': 'supermarkets = ["picnic"]\npantry_subtraction = \nmore' });
		const { settings, error } = await readHouseholdSettings(broken);
		expect(settings.supermarkets).toEqual([]);
		expect(error).toMatch(/^config\/sous\.toml cannot be read, so all household settings are off: \S/v);
		expect(error).not.toContain('\n');
		const unreadable = await setup({ 'config/sous.toml/note': 'x' });
		expect(await readHouseholdSettings(unreadable)).toEqual({
			settings: { pantrySubtraction: 'show', supermarkets: [], preferOrganic: false },
			error: 'All household settings are off: config/sous.toml cannot be read: EISDIR: illegal operation on a directory, read'
		});
	});

	it('reads show when the file is missing, and writes the mode and commits it as the user at once', async () => {
		const store = await setup();
		expect(await readHouseholdSettings(store)).toEqual({
			settings: { pantrySubtraction: 'show', supermarkets: [], preferOrganic: false },
			error: null
		});
		await setPantrySubtraction(store, alice, 'subtract');
		expect(await store.readData('config/sous.toml')).toBe('pantry_subtraction = "subtract"\n');
		expect(git(directoryOf(store), 'log', '-1', '--format=%an <%ae>|%s').trim()).toBe('Alice <alice@test>|Turn on pantry subtraction');
		expect(git(directoryOf(store), 'status', '--porcelain', 'config')).toBe('');
		await setPantrySubtraction(store, alice, 'show');
		expect(git(directoryOf(store), 'log', '-1', '--format=%s').trim()).toBe('Turn off pantry subtraction');
		await setPreferOrganic(store, alice, true);
		expect(git(directoryOf(store), 'log', '-1', '--format=%s').trim()).toBe('Turn on organic products first');
		const { settings } = await readHouseholdSettings(store);
		expect(settings).toEqual({ pantrySubtraction: 'show', supermarkets: [], preferOrganic: true });
		await setPreferOrganic(store, alice, false);
		expect(git(directoryOf(store), 'log', '-1', '--format=%s').trim()).toBe('Turn off organic products first');
	});

	it('replaces a bad mode, never overwrites a file that is not TOML or has a different wrong key, and passes a failed read on', async () => {
		const store = await setup({ 'config/sous.toml': 'theme = "dark"\npantry_subtraction = "hide"\n' });
		await setPantrySubtraction(store, alice, 'subtract');
		expect(await store.readData('config/sous.toml')).toBe('theme = "dark"\npantry_subtraction = "subtract"\n');

		const broken = await setup({ 'config/sous.toml': 'theme = \n' });
		const write = setPantrySubtraction(broken, alice, 'subtract');
		await expect(write).rejects.toMatchObject({ status: 409 });
		await expect(write).rejects.toThrow(/^config\/sous\.toml cannot be read: .+\. Fix the file in git first\.$/v);
		expect(await broken.readData('config/sous.toml')).toBe('theme = \n');

		const wrong = await setup({ 'config/sous.toml': 'supermarkets = "all"\n' });
		await expect(setPantrySubtraction(wrong, alice, 'subtract')).rejects.toThrow(
			'config/sous.toml has a wrong value: supermarkets is "all", but it must be a list of these names: "albert-heijn", "picnic". Fix the file in git first.'
		);
		expect(await wrong.readData('config/sous.toml')).toBe('supermarkets = "all"\n');

		const failing = await setup({ 'config/sous.toml': 'pantry_subtraction = "show"\n' });
		const failure = new Error('EIO: i/o error, read');
		vi.spyOn(failing, 'readData').mockRejectedValueOnce(failure);
		await expect(setPantrySubtraction(failing, alice, 'subtract')).rejects.toBe(failure);
		expect(await failing.readData('config/sous.toml')).toBe('pantry_subtraction = "show"\n');
	});
});
