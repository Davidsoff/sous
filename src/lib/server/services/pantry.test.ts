import { afterEach, describe, expect, it } from 'vitest';
import type { RecipeStore } from '../store';
import { alice, git } from '../test-helpers';
import { deletePantryItem, readAisles, readPantry, saveAisleText, savePantryItem, setAisle } from './pantry';
import { holdFirstRead, seededStore } from './test-store';

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
	await cleanup?.();
	cleanup = null;
});

async function setup(files: Record<string, string> = {}): Promise<RecipeStore> {
	const seeded = await seededStore(files);
	cleanup = seeded.cleanup;
	return seeded.store;
}

const item = (name: string, section: string, quantity: string | null = null) => {
	return {
		name,
		section,
		quantity: quantity === null ? null : { value: { kind: 'number' as const, value: Number(quantity) }, unit: 'g', scalable: true },
		low: null,
		expire: null,
		bought: null
	};
};

describe('pantry service', () => {
	it('adds, edits, moves and removes items', async () => {
		const store = await setup();
		expect(await readPantry(store)).toEqual({ items: [], error: null });
		await savePantryItem(store, alice, item(' rice ', ' dry ', '500'), null);
		await savePantryItem(store, alice, item('olive oil', 'oils'), null);
		await expect(savePantryItem(store, alice, item('Rice', 'dry'), null)).rejects.toMatchObject({ status: 409 });
		await savePantryItem(store, alice, item('rice', 'dry', '250'), { name: 'rice', section: 'dry' });
		await savePantryItem(store, alice, item('basmati rice', 'dry', '250'), { name: 'rice', section: 'dry' });
		await expect(savePantryItem(store, alice, item('x', 'dry'), { name: 'rice', section: 'dry' })).rejects.toMatchObject({ status: 404 });
		await expect(savePantryItem(store, alice, item('olive oil', 'oils'), { name: 'basmati rice', section: 'dry' })).rejects.toMatchObject({
			status: 409
		});
		await expect(savePantryItem(store, alice, item(' ', 'dry'), null)).rejects.toMatchObject({ name: 'InputError', status: 400 });
		await expect(savePantryItem(store, alice, item('x', ' '), null)).rejects.toMatchObject({ name: 'InputError', status: 400 });
		expect(await store.readData('config/pantry.conf')).toBe('[dry]\nbasmati_rice = "250%g"\n\n[oils]\nolive_oil = {  }\n');
		await deletePantryItem(store, alice, { name: 'Olive Oil', section: 'oils' });
		await expect(deletePantryItem(store, alice, { name: 'olive oil', section: 'oils' })).rejects.toMatchObject({ status: 404 });
		const pantry = await readPantry(store);
		expect(pantry.items.map((index) => index.name)).toEqual(['basmati rice']);
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe(
			'Add rice in the pantry; Add olive oil in the pantry; Update rice in the pantry; Update basmati rice in the pantry; Remove Olive Oil from the pantry'
		);
	});

	it('will not overwrite a broken file', async () => {
		const store = await setup({ 'config/pantry.conf': '[dry\nrice = 1' });
		const { items, error } = await readPantry(store);
		expect(items).toEqual([]);
		expect(error).toMatch(/^config\/pantry.conf is not valid TOML: /v);
		await expect(savePantryItem(store, alice, item('rice', 'dry'), null)).rejects.toMatchObject({ status: 409 });
		await expect(deletePantryItem(store, alice, { name: 'rice', section: 'dry' })).rejects.toThrow('Fix the file in git first.');
		expect(await store.readData('config/pantry.conf')).toBe('[dry\nrice = 1');
	});

	it('says what is wrong in plain words', async () => {
		const store = await setup({ 'config/pantry.conf': '[dry]\nrice = "1%kg"\n' });
		await expect(savePantryItem(store, alice, item(' ', 'dry'), null)).rejects.toThrow('Name the item');
		await expect(savePantryItem(store, alice, item('x', ' '), null)).rejects.toThrow('Pick a section for the item');
		await expect(savePantryItem(store, alice, item('x', 'dry'), { name: 'Flour', section: 'dry' })).rejects.toThrow(
			'Flour is no longer in the pantry'
		);
		await expect(savePantryItem(store, alice, item(' Rice ', ' dry '), null)).rejects.toThrow('Rice is already in dry');
		await expect(deletePantryItem(store, alice, { name: 'Flour', section: 'dry' })).rejects.toThrow('Flour is not in the pantry');
		await expect(setAisle(store, alice, ' ', 'produce')).rejects.toThrow('Name the ingredient');
		await expect(setAisle(store, alice, 'x', 'a[b')).rejects.toThrow('Pick an aisle');
	});

	it('shows only the first line of a TOML error', async () => {
		const store = await setup({ 'config/pantry.conf': '[dry\nrice = 1' });
		const pantry = await readPantry(store);
		expect(pantry.error).toBe('config/pantry.conf is not valid TOML: Invalid TOML document: illegal character in key');
	});

	it('tells items apart by section and ignores spaces around section names', async () => {
		const store = await setup({ 'config/pantry.conf': '["dry "]\nrice = "1%kg"\n' });
		await savePantryItem(store, alice, item('rice', 'freezer'), null);
		await savePantryItem(store, alice, item('rice', 'dry', '2'), { name: 'rice', section: ' dry' });
		const pantry = await readPantry(store);
		expect(pantry.items.map((index) => [index.name, index.section])).toEqual([
			['rice', 'dry'],
			['rice', 'freezer']
		]);
		await deletePantryItem(store, alice, { name: ' rice ', section: ' freezer ' });
		const pantry2 = await readPantry(store);
		expect(pantry2.items.map((index) => [index.name, index.section])).toEqual([['rice', 'dry']]);
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe(
			'Add rice in the pantry; Update rice in the pantry; Remove rice from the pantry'
		);
	});

	it('keeps both of two pantry changes made at the same time', async () => {
		const store = await setup({ 'config/pantry.conf': '[dry]\nrice = "1%kg"\n' });
		const { reached, release } = holdFirstRead(store, 'config/pantry.conf');
		const first = savePantryItem(store, alice, item('flour', 'dry'), null);
		await reached;
		const second = deletePantryItem(store, alice, { name: 'rice', section: 'dry' });
		release();
		await Promise.all([first, second]);
		const pantry = await readPantry(store);
		expect(pantry.items.map((index) => index.name)).toEqual(['flour']);
	});
});

describe('aisle service', () => {
	it('edits the aisle file', async () => {
		const store = await setup();
		expect(await readAisles(store)).toEqual({ categories: [], text: '' });
		expect(await saveAisleText(store, alice, '[produce]\napples')).toEqual([{ name: 'produce', items: [['apples']] }]);
		expect(await store.readData('config/aisle.conf')).toBe('[produce]\napples\n');
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe('Update aisles');
		await saveAisleText(store, alice, '');
		expect(await store.readData('config/aisle.conf')).toBe('');
		await setAisle(store, alice, ' pears ', ' produce ');
		const aisles = await readAisles(store);
		expect(aisles.text).toBe('[produce]\npears\n');
		await expect(setAisle(store, alice, ' ', 'produce')).rejects.toMatchObject({ name: 'InputError', status: 400 });
		await expect(setAisle(store, alice, 'x', ' ')).rejects.toMatchObject({ name: 'InputError', status: 400 });
		await expect(setAisle(store, alice, 'x', 'a]b')).rejects.toMatchObject({ status: 400 });
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe('Put pears in produce');
	});

	it('keeps both of two aisle assignments made at the same time', async () => {
		const store = await setup({ 'config/aisle.conf': '[produce]\napples\n' });
		const { reached, release } = holdFirstRead(store, 'config/aisle.conf');
		const first = setAisle(store, alice, 'pears', 'produce');
		await reached;
		const second = setAisle(store, alice, 'milk', 'dairy');
		release();
		await Promise.all([first, second]);
		const aisles = await readAisles(store);
		expect(aisles.text).toBe('[produce]\napples\npears\n\n[dairy]\nmilk\n');
	});
});
