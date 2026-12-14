import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RecipeStore } from '../store';
import { alice, git } from '../test-helpers';
import { readHouseholdSettings, setPantrySubtraction } from './household';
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
	it('reads show when the file is missing', async () => {
		const store = await setup();
		expect(await readHouseholdSettings(store)).toEqual({ settings: { pantrySubtraction: 'show' }, error: null });
	});

	it('reads the mode from config/sous.toml', async () => {
		const store = await setup({ 'config/sous.toml': 'pantry_subtraction = "subtract"\n' });
		expect(await readHouseholdSettings(store)).toEqual({ settings: { pantrySubtraction: 'subtract' }, error: null });
	});

	it('gives show and says why when the file cannot be read', async () => {
		const store = await setup({ 'config/sous.toml': 'pantry_subtraction = "hide"\n' });
		expect(await readHouseholdSettings(store)).toEqual({
			settings: { pantrySubtraction: 'show' },
			error:
				'config/sous.toml cannot be read, so pantry subtraction is off: pantry_subtraction is "hide", but it must be "show" or "subtract"'
		});
		const broken = await setup({ 'config/sous.toml': 'pantry_subtraction = \nmore' });
		const { error } = await readHouseholdSettings(broken);
		expect(error).toMatch(/^config\/sous\.toml cannot be read, so pantry subtraction is off: \S/v);
		expect(error).not.toContain('\n');
	});

	it('writes the mode and commits it as the user at once', async () => {
		const store = await setup();
		await setPantrySubtraction(store, alice, 'subtract');
		expect(await store.readData('config/sous.toml')).toBe('pantry_subtraction = "subtract"\n');
		expect(git(store.root, 'log', '-1', '--format=%an <%ae>|%s').trim()).toBe('Alice <alice@test>|Turn on pantry subtraction');
		expect(git(store.root, 'status', '--porcelain', 'config')).toBe('');
		await setPantrySubtraction(store, alice, 'show');
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe('Turn off pantry subtraction');
		const { settings } = await readHouseholdSettings(store);
		expect(settings).toEqual({ pantrySubtraction: 'show' });
	});

	it('replaces a bad mode but never overwrites a file that is not TOML', async () => {
		const store = await setup({ 'config/sous.toml': 'theme = "dark"\npantry_subtraction = "hide"\n' });
		await setPantrySubtraction(store, alice, 'subtract');
		expect(await store.readData('config/sous.toml')).toBe('theme = "dark"\npantry_subtraction = "subtract"\n');

		const broken = await setup({ 'config/sous.toml': 'theme = \n' });
		const write = setPantrySubtraction(broken, alice, 'subtract');
		await expect(write).rejects.toMatchObject({ status: 409 });
		await expect(write).rejects.toThrow(/^config\/sous\.toml is not valid TOML: .+\. Fix the file in git first\.$/v);
		expect(await broken.readData('config/sous.toml')).toBe('theme = \n');
	});

	it('reports a failed read as the read error, not as a TOML problem', async () => {
		const store = await setup({ 'config/sous.toml': 'pantry_subtraction = "show"\n' });
		const failure = new Error('EIO: i/o error, read');
		vi.spyOn(store, 'readData').mockRejectedValueOnce(failure);
		await expect(setPantrySubtraction(store, alice, 'subtract')).rejects.toBe(failure);
		expect(await store.readData('config/sous.toml')).toBe('pantry_subtraction = "show"\n');
	});
});
