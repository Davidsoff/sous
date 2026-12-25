import { onTestFinished, describe, expect, it } from 'vitest';
import { addLooseItems, check } from '../shopping';
import { seededStore } from '../services/test-store';
import type { RecipeStore } from '../store';
import { alice, failure, git } from '../test-helpers';
import { neededAmounts, type BasketReview, type ReviewedItem } from '../../cooklang/supermarket';
import { basketReview, confirmFill, fillBasket, matchProduct, setNeverHere, setSupermarket, supermarketChoices } from '.';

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

// What the browser sends: each item of the review, with the product id and the pack count that `choose` gives.
function reviewed({ items }: BasketReview, choose: (key: string) => [string | null, number]): ReviewedItem[] {
	return items.map((item) => {
		const [productId, packCount] = choose(item.key);
		return { key: item.key, ...neededAmounts(item), productId, packCount };
	});
}

async function withItems(count: number): Promise<RecipeStore> {
	const lines = Array.from({ length: count }, (_, index) => `item ${String(index + 1)}{1}\n`);
	return setup({ 'config/sous.toml': ON, '.shopping-list': lines.join('') });
}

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

	it('gives the product match under the common name or a synonym, and puts the new items first', async () => {
		const store = await setup({
			'config/sous.toml': ON,
			'config/aisle.conf': '[dairy]\nparmesan|parmigiano|grana\nmilk|melk\neggs\n',
			'config/product-matches.toml':
				'[albert-heijn.grana]\nid = "1"\nname = "Grana Padano"\npack_size = "150 g"\n\n[albert-heijn.melk]\nid = "2"\nname = "Melk"\n\n[albert-heijn.milk]\nid = "3"\nname = "Halfvolle melk"\n'
		});
		const { items } = await basketReview(store, 'albert-heijn');
		expect(items.map((item) => [item.name, item.product])).toEqual([
			['eggs', null],
			['salt', null],
			['spaghetti', null],
			['parmesan', { id: '1', name: 'Grana Padano', packSize: '150 g' }],
			['milk', { id: '3', name: 'Halfvolle melk', packSize: null }]
		]);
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

describe('product match', () => {
	const address = 'https://www.ah.nl/producten/product/wi58169/ah-courgette';

	it('saves the product of a pasted address for the common name, as the user, and uses it again for a synonym', async () => {
		const store = await setup({
			'config/sous.toml': ON,
			'.shopping-list': 'zucchini{2}\n',
			'config/aisle.conf': '[veg]\ncourgette|zucchini\n'
		});
		const review = await matchProduct(store, alice, 'albert-heijn', 'courgette', address);
		const product = { id: '58169', name: 'AH courgette', packSize: null };
		expect(review).toMatchObject({ supermarket: albertHeijn, items: [{ key: 'courgette', product }] });
		expect(await store.readData('config/product-matches.toml')).toBe('[albert-heijn.courgette]\nid = "58169"\nname = "AH courgette"\n');
		expect(await basketReview(store, 'albert-heijn')).toEqual(review);

		await matchProduct(store, alice, 'albert-heijn', 'courgette', 'https://www.ah.nl/producten/product/wi7/courgette-bio');
		expect(await store.readData('config/product-matches.toml')).toBe('[albert-heijn.courgette]\nid = "7"\nname = "Courgette bio"\n');
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%an|%s', '--name-only').trim()).toBe(
			'Alice|Match courgette with AH courgette at Albert Heijn; Match courgette with Courgette bio at Albert Heijn\n\nconfig/product-matches.toml'
		);
	});

	it('reads the forms of an Albert Heijn address, and refuses each other address', async () => {
		const store = await setup({ 'config/sous.toml': ON });
		const product = async (pasted: string) => {
			const { items } = await matchProduct(store, alice, 'albert-heijn', 'milk', pasted);
			const { id, name } = items.find((item) => item.key === 'milk')?.product ?? {};
			return [id, name];
		};
		for (const [pasted, id, name] of [
			// eslint-disable-next-line unicorn/prefer-https -- a user can paste an old address
			['  http://ah.nl/producten/product/wi1/melk/?utm=x#top ', '1', 'Melk'],
			['www.ah.nl/producten/product/wi2/cr%C3%A8me--fra%C3%AEche%00%0A', '2', 'Crème fraîche'],
			['HTTPS://WWW.AH.NL/producten/product/wi3', '3', 'Product 3'],
			['https://www.ah.nl/producten/product/wi4/-', '4', 'Product 4'],
			['https://www.ah.nl/producten/product/wi5/ahorn', '5', 'Ahorn']
		] as const) {
			expect(await product(pasted), pasted).toEqual([id, name]);
		}
		for (const pasted of [
			'milk',
			'http://',
			'https://www.ah.nl/producten/product/wi1/%zz',
			'https://www.ah.nl/producten/product/wi/melk',
			'https://www.ah.nl/producten/product/wi1x/melk',
			'https://www.ah.nl/nl/producten/product/wi1/melk',
			'https://www.ah.nl/producten/product/wi1/melk/nog-iets',
			'https://www.ah.nl.example.com/producten/product/wi1/melk',
			'https://www.jumbo.com/producten/product/wi1/melk'
		]) {
			expect(await failure(matchProduct(store, alice, 'albert-heijn', 'milk', pasted)), pasted).toMatchObject({
				status: 400,
				message:
					'This is not the address of a product at Albert Heijn. Open the page of the product and copy its address, for example https://www.ah.nl/producten/product/wi58169.'
			});
		}
	});

	it('refuses an item that is not left to buy and a file that it cannot read, and writes nothing', async () => {
		const store = await setup({ 'config/sous.toml': ON });
		expect(await failure(matchProduct(store, alice, 'albert-heijn', 'bananas', address))).toMatchObject({
			status: 404,
			message: 'That item is no longer left to buy'
		});
		expect(await failure(setNeverHere(store, alice, 'albert-heijn', 'bananas', true))).toMatchObject({ status: 404 });
		expect(store.dataExists('config/product-matches.toml')).toBe(false);

		const file = '[albert-heijn]\nmilk = 1\n';
		const broken = await setup({ 'config/sous.toml': ON, 'config/product-matches.toml': file });
		const problem = {
			status: 409,
			message: expect.stringMatching(
				/^config\/product-matches\.toml cannot be read: the product match of "milk" .* Fix the file in git first\.$/v
			) as string
		};
		expect(await failure(basketReview(broken, 'albert-heijn'))).toMatchObject(problem);
		expect(await failure(matchProduct(broken, alice, 'albert-heijn', 'milk', address))).toMatchObject(problem);
		expect(await broken.readData('config/product-matches.toml')).toBe(file);
		const off = await setup();
		expect(await failure(matchProduct(off, alice, 'albert-heijn', 'milk', address))).toMatchObject({ status: 409 });
		expect(await failure(setNeverHere(off, alice, 'albert-heijn', 'milk', true))).toMatchObject({ status: 409 });
	});
});

const states = ({ items }: BasketReview) => items.map((item) => [item.name, item.neverHere, item.product?.name]);

describe('never here', () => {
	const FILE = 'config/product-matches.toml';

	it('marks an ingredient under its common name, and gives the earlier match back without the mark', async () => {
		const before =
			'[albert-heijn.melk]\nid = "2"\nname = "Melk"\n\n[picnic.milk]\nid = "s1"\nname = "Verse melk"\n\n[picnic.eggs]\nnever_here = true\n';
		const store = await setup({
			'config/sous.toml': ON,
			'.shopping-list': 'melk{1%l}\neggs{6}\n',
			'config/aisle.conf': '[dairy]\nmilk|melk\neggs\n',
			[FILE]: before
		});
		const unmarked = [
			['eggs', false, undefined],
			['milk', false, 'Melk']
		];
		expect(states(await basketReview(store, 'albert-heijn'))).toEqual(unmarked);
		await setNeverHere(store, alice, 'albert-heijn', 'milk', true);
		// A marked item needs no decision, so it does not go first.
		const marked = await setNeverHere(store, alice, 'albert-heijn', 'eggs', true);
		expect(states(marked)).toEqual([
			['milk', true, 'Melk'],
			['eggs', true, undefined]
		]);
		expect(await basketReview(store, 'albert-heijn')).toEqual(marked);
		expect(await store.readData(FILE)).toContain('\n[albert-heijn.milk]\nnever_here = true\n');

		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%an|%s').trim()).toBe(
			'Alice|Never buy milk at Albert Heijn; Never buy eggs at Albert Heijn'
		);

		expect(states(await setNeverHere(store, alice, 'albert-heijn', 'eggs', false))).toEqual([
			['eggs', false, undefined],
			['milk', true, 'Melk']
		]);
		expect(states(await setNeverHere(store, alice, 'albert-heijn', 'milk', false))).toEqual(unmarked);
		expect(await store.readData(FILE)).toBe(before);
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe('Buy eggs at Albert Heijn again; Buy milk at Albert Heijn again');
	});

	it('keeps a mark under a synonym when the user chooses a product, until the user removes it', async () => {
		const store = await setup({
			'config/sous.toml': ON,
			'.shopping-list': 'milk{1%l}\n',
			'config/aisle.conf': '[dairy]\nmilk|melk\n',
			[FILE]: '[albert-heijn.melk]\nnever_here = true\n'
		});
		const address = 'https://www.ah.nl/producten/product/wi1/melk';
		expect(states(await matchProduct(store, alice, 'albert-heijn', 'milk', address))).toEqual([['milk', true, 'Melk']]);
		expect(states(await setNeverHere(store, alice, 'albert-heijn', 'milk', false))).toEqual([['milk', false, 'Melk']]);
		expect(await store.readData(FILE)).toBe('[albert-heijn.milk]\nid = "1"\nname = "Melk"\n');
	});
});

describe('fill basket', () => {
	it('makes links of at most 25 products, with one entry for the items of the same product', async () => {
		const linksFor = async (count: number) => {
			const store = await withItems(count);
			const items = reviewed(await basketReview(store, 'albert-heijn'), (key) => [key.replace('item ', ''), 2]);
			const { links } = await fillBasket(store, 'albert-heijn', items);
			return links.map(({ url, productCount }) => [url.match(/[&?]p=/gv)?.length, productCount]);
		};
		expect(await linksFor(25)).toEqual([[25, 25]]);
		expect(await linksFor(26)).toEqual([
			[25, 25],
			[1, 1]
		]);

		const store = await withItems(4);
		const chosen = new Map<string, [string | null, number]>([
			['item 1', ['58169', 5]],
			['item 2', ['7&x', 1]],
			['item 3', [null, 4]],
			['item 4', ['58169', 5]]
		]);
		const items = reviewed(await basketReview(store, 'albert-heijn'), (key) => chosen.get(key) ?? [null, 1]);
		expect(await fillBasket(store, 'albert-heijn', items)).toEqual({
			links: [{ url: 'https://www.ah.nl/mijnlijst/add-multiple?p=58169:5&p=7%26x:1', productCount: 2 }]
		});
		const different = items.map((item) => (item.key === 'item 4' ? { ...item, packCount: 3 } : item));
		expect(await failure(fillBasket(store, 'albert-heijn', different))).toMatchObject({
			status: 400,
			message: 'Items with the same product must have the same "packCount"'
		});
	});

	it('refuses a fill after a change of the list, and does not care about the order of the items', async () => {
		const files = { 'config/sous.toml': ON, '.shopping-list': 'milk{1%l}\n./Pasta\n  ? parmesan{50%g}\n' };
		const store = await setup(files);
		const items = reviewed(await basketReview(store, 'albert-heijn'), () => ['1', 1]);
		await expect(fillBasket(store, 'albert-heijn', items.toReversed())).resolves.toMatchObject({ links: [{ productCount: 1 }] });
		for (const list of [
			files['.shopping-list'].replace('1%l', '2%l'),
			files['.shopping-list'].replace('50%g', '60%g'),
			`${files['.shopping-list']}bananas{6}\n`,
			files['.shopping-list'].replace('milk{1%l}\n', '')
		]) {
			const changed = await setup({ ...files, '.shopping-list': list });
			expect(await failure(fillBasket(changed, 'albert-heijn', items)), list).toMatchObject({
				status: 409,
				message: 'The shopping list changed after this review. Check the items again.'
			});
		}
	});

	it('refuses a fill without a product, and a supermarket that is off or that has no web link', async () => {
		const store = await withItems(1);
		const review = await basketReview(store, 'albert-heijn');
		const none = reviewed(review, () => [null, 1]);
		expect(await failure(fillBasket(store, 'albert-heijn', none))).toMatchObject({ status: 400, message: 'Select at least one item' });
		const off = await setup();
		expect(await failure(fillBasket(off, 'albert-heijn', none))).toMatchObject({ status: 409 });

		const picnic = await setup({ 'config/sous.toml': 'supermarkets = ["picnic"]\n' });
		const problem = { status: 409, message: 'Sous cannot fill a basket at Picnic yet' };
		expect(await failure(fillBasket(picnic, 'picnic', none))).toMatchObject(problem);
		expect(await failure(matchProduct(picnic, alice, 'picnic', 'item 1', '1'))).toMatchObject(problem);
		expect(await failure(setNeverHere(picnic, alice, 'picnic', 'milk', true))).toMatchObject(problem);
		expect(picnic.dataExists('config/product-matches.toml')).toBe(false);
	});
});

describe('confirm a fill', () => {
	it('puts the items in basket as the user, and the next review and fill have only what is still left to buy', async () => {
		const store = await setup({ 'config/sous.toml': ON, '.shopping-list': 'eggs{6}\nmilk{1%l}\n' });
		const items = [
			{ key: 'eggs', quantities: ['6'], optionalQuantities: [] },
			{ key: 'milk', quantities: ['1%l'], optionalQuantities: [] }
		];
		expect(await confirmFill(store, alice, 'albert-heijn', items)).toEqual({ supermarket: albertHeijn, items: [] });
		expect(await store.readData('.shopping-in-basket')).toBe('+ albert-heijn milk{1%l}\n+ albert-heijn eggs{6}\n');

		const { entries } = await addLooseItems(store, alice, ['4 eggs']);
		expect(entries).toHaveLength(3);
		const review = await basketReview(store, 'albert-heijn');
		expect(review.items).toMatchObject([{ key: 'eggs', quantities: [{ value: { value: 4 } }] }]);
		await expect(
			fillBasket(
				store,
				'albert-heijn',
				reviewed(review, () => ['1', 1])
			)
		).resolves.toMatchObject({ links: [{ productCount: 1 }] });

		const off = await setup();
		expect(await failure(confirmFill(off, alice, 'albert-heijn', items))).toMatchObject({ status: 409 });
		expect(off.dataExists('.shopping-in-basket')).toBe(false);
	});
});
