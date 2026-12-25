import { onTestFinished, describe, expect, it } from 'vitest';
import { check } from '../shopping';
import { seededStore } from '../services/test-store';
import type { RecipeStore } from '../store';
import { alice, failure, git } from '../test-helpers';
import { basketReview, setSupermarket, supermarketChoices } from '.';

const albertHeijn = { id: 'albert-heijn', name: 'Albert Heijn' };
const picnicOff = { id: 'picnic', name: 'Picnic', on: false, hasReview: false };
const ON = 'supermarkets = ["albert-heijn"]\n';

async function setup(files: Record<string, string> = {}): Promise<RecipeStore> {
	const seeded = await seededStore({
		'Pasta.cook': '---\ntitle: Pasta\nservings: 2\n---\nCook @spaghetti{200%g} with @salt{}.\n',
		'.shopping-list': './Pasta\n  ? parmesan{50%g}\neggs{6}\nmilk{1%l}\n',
		'config/aisle.conf': '[dairy]\nparmesan\nmilk\neggs\n',
		'config/pantry.conf': '[pantry]\nspaghetti = "50%g"\nsalt = "1%kg"\n',
		...files
	});
	onTestFinished(seeded.cleanup);
	return seeded.store;
}

const grams = (value: number) => ({ value: { kind: 'number', value }, unit: 'g' });

describe('turn on a supermarket', () => {
	it('has each supermarket off at first, and turns one on and off for the household as the user', async () => {
		const store = await setup({ 'config/sous.toml': 'pantry_subtraction = "subtract"\n' });
		expect(await supermarketChoices(store)).toEqual([{ ...albertHeijn, on: false, hasReview: true }, picnicOff]);

		await setSupermarket(store, alice, 'albert-heijn', true);
		expect(await store.readData('config/sous.toml')).toBe('pantry_subtraction = "subtract"\nsupermarkets = [ "albert-heijn" ]\n');
		expect(git(store.root, 'log', '-1', '--format=%an|%s').trim()).toBe('Alice|Turn on Albert Heijn');
		expect(await supermarketChoices(store)).toEqual([{ ...albertHeijn, on: true, hasReview: true }, picnicOff]);

		await setSupermarket(store, alice, 'albert-heijn', false);
		expect(await store.readData('config/sous.toml')).toBe('pantry_subtraction = "subtract"\n');
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe('Turn off Albert Heijn');
	});

	it('does not change a settings file with a wrong value', async () => {
		const file = 'pantry_subtraction = "hide"\n';
		const store = await setup({ 'config/sous.toml': file });
		expect(await failure(setSupermarket(store, alice, 'albert-heijn', true))).toMatchObject({
			status: 409,
			message:
				'config/sous.toml cannot be read: pantry_subtraction is "hide", but it must be "show" or "subtract". Fix the file in git first.'
		});
		expect(await store.readData('config/sous.toml')).toBe(file);
	});
});

describe('review', () => {
	it('shows each item that is left to buy in the order of the aisles, also an optional one, with its amounts and its pantry note', async () => {
		const store = await setup({ 'config/sous.toml': ON });
		await check(store, alice, 'eggs');
		const review = await basketReview(store, 'albert-heijn');
		expect(review.supermarket).toEqual(albertHeijn);
		const item = { quantities: [], optionalQuantities: [], optionalOnly: false, sources: ['Pasta'], loose: false, pantry: null };
		expect(review.items).toMatchObject([
			{ ...item, key: 'parmesan', name: 'parmesan', optionalQuantities: [grams(50)], optionalOnly: true },
			{ ...item, key: 'milk', name: 'milk', quantities: [{ unit: 'l' }], sources: [], loose: true },
			{ ...item, key: 'salt', name: 'salt', pantry: '1 kg' },
			{ ...item, key: 'spaghetti', name: 'spaghetti', quantities: [grams(200)], pantry: '50 g' }
		]);
		expect(review.items.at(0)).not.toHaveProperty('uses');
	});

	it('leaves out the items and the amounts that are already at home', async () => {
		const store = await setup({ 'config/sous.toml': `pantry_subtraction = "subtract"\n${ON}` });
		const { items } = await basketReview(store, 'albert-heijn');
		expect(items.map((item) => item.name)).toEqual(['parmesan', 'milk', 'eggs', 'spaghetti']);
		expect(items.at(-1)?.quantities).toMatchObject([grams(150)]);
	});

	it('refuses a supermarket that is off or that Sous does not have, and says why', async () => {
		const cases = [
			['', 'albert-heijn', 409, 'Albert Heijn is off. Turn it on in Settings.'],
			[
				'supermarkets = "all"\n',
				'albert-heijn',
				409,
				/^config\/sous\.toml cannot be read, so all household settings are off: supermarkets is "all"/v
			],
			['supermarkets = ["picnic"]\n', 'picnic', 409, 'Sous cannot fill a basket at Picnic yet'],
			[ON, 'constructor', 404, 'Sous has no supermarket "constructor"']
		] as const;
		for (const [file, id, status, message] of cases) {
			const store = await setup({ 'config/sous.toml': file });
			expect(await failure(basketReview(store, id))).toMatchObject({
				status,
				message: typeof message === 'string' ? message : (expect.stringMatching(message) as string)
			});
		}
	});
});
