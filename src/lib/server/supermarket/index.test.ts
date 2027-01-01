import { onTestFinished, describe, expect, it, vi } from 'vitest';
import { addLooseItems, check } from '../shopping';
import { seededStore } from '../services/test-store';
import type { RecipeStore } from '../store';
import { alice, directoryOf, failure, git } from '../test-helpers';
import { NO_PICNIC } from './test-picnic';
import { neededAmounts, type BasketFill, type BasketReview, type ReviewedItem } from '../../cooklang/supermarket';
import { ALBERT_HEIJN_PRODUCTS } from '../../../test/fixtures/albert-heijn-products';
import {
	acceptProduct,
	basketReview,
	confirmFill,
	createProductFile,
	fillBasket,
	matchProduct,
	searchProducts,
	setNeverHere,
	setSupermarket,
	supermarketChoices,
	type ProductSources
} from '.';

const albertHeijn = { id: 'albert-heijn', name: 'Albert Heijn' };
const picnicOff = { id: 'picnic', name: 'Picnic', on: false };
const ON = 'supermarkets = ["albert-heijn"]\n';
const NO_FILE: ProductSources = { picnic: NO_PICNIC, productFile: async () => ({ products: null, problem: 'No file' }) };

type Entry = object | string | null;

const fileText = (entries: Entry[]) => JSON.stringify([null, { n: 'jumbo', d: [] }, { n: 'ah', d: entries }]);

// `text` gives the text of the file, or throws when the download fails.
function sourcesFrom(text: () => string | Promise<string>) {
	const fetchPage = vi.fn(async (_url: string, _accept: string, _maxBytes: number) => ({ body: Buffer.from(await text()) }));
	return { fetchPage, picnic: NO_PICNIC, productFile: createProductFile(fetchPage) };
}

const withProducts = (entries: Entry[] = ALBERT_HEIJN_PRODUCTS) => sourcesFrom(() => fileText(entries));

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
		expect(await supermarketChoices(store)).toEqual([{ ...albertHeijn, on: false }, picnicOff]);

		await setSupermarket(store, alice, 'albert-heijn', true);
		expect(await store.readData('config/sous.toml')).toBe('pantry_subtraction = "subtract"\nsupermarkets = [ "albert-heijn" ]\n');
		expect(git(directoryOf(store), 'log', '-1', '--format=%an|%s').trim()).toBe('Alice|Turn on Albert Heijn');
		expect(await supermarketChoices(store)).toEqual([{ ...albertHeijn, on: true }, picnicOff]);

		await setSupermarket(store, alice, 'albert-heijn', false);
		expect(await store.readData('config/sous.toml')).toBe('pantry_subtraction = "subtract"\n');
		expect(git(directoryOf(store), 'log', '-1', '--format=%s').trim()).toBe('Turn off Albert Heijn');
	});

	it('does not change a settings file with a wrong value', async () => {
		for (const [file, problem] of [
			['pantry_subtraction = "hide"\n', 'pantry_subtraction is "hide", but it must be "show" or "subtract"'],
			// Without the refusal, the change would remove the id that this version of Sous does not know.
			['supermarkets = ["jumbo"]\n', 'supermarkets is ["jumbo"], but it must be a list of these names: "albert-heijn", "picnic"']
		] as const) {
			const store = await setup({ 'config/sous.toml': file });
			expect(await failure(setSupermarket(store, alice, 'albert-heijn', true))).toMatchObject({
				status: 409,
				message: `config/sous.toml has a wrong value: ${problem}. Fix the file in git first.`
			});
			expect(await store.readData('config/sous.toml')).toBe(file);
		}
	});
});

describe('review', () => {
	it('shows each item that is left to buy in the order of the aisles, also an optional one, with its amounts and its pantry note', async () => {
		const store = await setup({ 'config/sous.toml': ON });
		await check(store, alice, 'eggs');
		const review = await basketReview(store, NO_FILE, 'albert-heijn');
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
		const { items } = await basketReview(store, NO_FILE, 'albert-heijn');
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
		const { items } = await basketReview(store, NO_FILE, 'albert-heijn');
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
				/^config\/sous\.toml has a wrong value: supermarkets is "all", .* Sous uses the default instead\.$/v
			],
			['pantry_subtraction = "hide"\n', 'albert-heijn', 409, 'Albert Heijn is off. Turn it on in Settings.'],
			['supermarkets = \n', 'albert-heijn', 409, /^config\/sous\.toml cannot be read, so all household settings are off: \S/v],
			[ON, 'constructor', 404, 'Sous has no supermarket "constructor"']
		] as const;
		for (const [file, id, status, message] of cases) {
			const store = await setup({ 'config/sous.toml': file });
			expect(await failure(basketReview(store, NO_FILE, id))).toMatchObject({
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
		const review = await matchProduct(store, NO_FILE, alice, 'albert-heijn', 'courgette', address);
		const product = { id: '58169', name: 'AH courgette', packSize: null };
		expect(review).toMatchObject({ supermarket: albertHeijn, items: [{ key: 'courgette', product }] });
		expect(await store.readData('config/product-matches.toml')).toBe(
			'[albert-heijn.courgette]\nid = "58169"\nname = "AH courgette"\nfrom_address = true\n'
		);
		expect(await basketReview(store, NO_FILE, 'albert-heijn')).toEqual(review);

		await matchProduct(store, NO_FILE, alice, 'albert-heijn', 'courgette', 'https://www.ah.nl/producten/product/wi7/courgette-bio');
		expect(await store.readData('config/product-matches.toml')).toBe(
			'[albert-heijn.courgette]\nid = "7"\nname = "Courgette bio"\nfrom_address = true\n'
		);
		await store.flush();
		expect(git(directoryOf(store), 'log', '-1', '--format=%an|%s', '--name-only').trim()).toBe(
			'Alice|Match courgette with AH courgette at Albert Heijn; Match courgette with Courgette bio at Albert Heijn\n\nconfig/product-matches.toml'
		);
	});

	it('reads the forms of an Albert Heijn address, and refuses each other address', async () => {
		const store = await setup({ 'config/sous.toml': ON });
		const product = async (pasted: string) => {
			const { items } = await matchProduct(store, NO_FILE, alice, 'albert-heijn', 'milk', pasted);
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
			expect(await failure(matchProduct(store, NO_FILE, alice, 'albert-heijn', 'milk', pasted)), pasted).toMatchObject({
				status: 400,
				message:
					'This is not the address of a product at Albert Heijn. Open the page of the product and copy its address, for example https://www.ah.nl/producten/product/wi58169.'
			});
		}
	});

	it('refuses an item that is not left to buy and a file that it cannot read, and writes nothing', async () => {
		const store = await setup({ 'config/sous.toml': ON });
		expect(await failure(matchProduct(store, NO_FILE, alice, 'albert-heijn', 'bananas', address))).toMatchObject({
			status: 404,
			message: 'That item is no longer left to buy'
		});
		expect(await failure(setNeverHere(store, NO_FILE, alice, 'albert-heijn', 'bananas', true))).toMatchObject({ status: 404 });
		expect(store.dataExists('config/product-matches.toml')).toBe(false);

		const file = '[albert-heijn]\nmilk = 1\n';
		const broken = await setup({ 'config/sous.toml': ON, 'config/product-matches.toml': file });
		const problem = {
			status: 409,
			message: expect.stringMatching(
				/^config\/product-matches\.toml cannot be read: the product match of "milk" .* Fix the file in git first\.$/v
			) as string
		};
		expect(await failure(basketReview(broken, NO_FILE, 'albert-heijn'))).toMatchObject(problem);
		expect(await failure(matchProduct(broken, NO_FILE, alice, 'albert-heijn', 'milk', address))).toMatchObject(problem);
		expect(await broken.readData('config/product-matches.toml')).toBe(file);
		const off = await setup();
		expect(await failure(matchProduct(off, NO_FILE, alice, 'albert-heijn', 'milk', address))).toMatchObject({ status: 409 });
		expect(await failure(setNeverHere(off, NO_FILE, alice, 'albert-heijn', 'milk', true))).toMatchObject({ status: 409 });
	});
});

// The names of the proposals for one loose item.
async function proposalsFor(line: string, settings = '', entries?: Entry[]): Promise<string[]> {
	const store = await setup({ 'config/sous.toml': `${ON}${settings}`, '.shopping-list': `${line}\n` });
	const { items } = await basketReview(store, withProducts(entries), 'albert-heijn');
	return items.flatMap((item) => (item.proposals ?? []).map(({ name, packSize }) => `${name}, ${packSize ?? ''}`));
}

function foundIn(line: string, ...names: string[]): Promise<string[]> {
	const entries = names.map((n, index) => ({ n, l: `wi${String(index)}` }));
	return proposalsFor(line, '', entries);
}

const matchText = (id: string, size: string) => `id = "${id}"\nname = "Melk"\n${size}`;
const savedText = (id: string, name: string, size: string) =>
	`[albert-heijn.milk]\nid = "${id}"\nname = "${name}"\npack_size = "${size}"\n`;

describe('proposals', () => {
	const melk = { id: '1525', name: 'AH Halfvolle melk', packSize: '1 l', price: 1.29 };

	it('proposes a product and the next best three for a new item, each with its pack size and its price', async () => {
		const store = await setup({ 'config/sous.toml': ON, '.shopping-list': 'halfvolle melk{1%l}\nspekjes{}\n' });
		const review = await basketReview(store, withProducts(), 'albert-heijn');
		expect(review).toMatchObject({ proposalProblem: null, blockedUntil: null, takesAddress: true });
		expect(review.items).toMatchObject([
			{
				name: 'halfvolle melk',
				product: null,
				goneProduct: null,
				proposals: [{ id: '33691', packSize: '0,5 l' }, melk, { id: '208300' }, { id: '61007' }]
			},
			{ name: 'spekjes', product: null, proposals: [] }
		]);
		expect(store.dataExists('config/product-matches.toml')).toBe(false);
	});

	it('compares whole words in singular and plural without case and accents, and sorts by extra words, last word and pack size', async () => {
		for (const [line, expected] of [
			['uien{500%g}', ['AH Gele uien, 1 kg', 'AH Gele uien, 3 stuks', 'AH Rode uien, 3 stuks', 'AH Gehakt met ui, ca. 120 g']],
			['Ui{3}', ['AH Gele uien, 3 stuks', 'AH Rode uien, 3 stuks', 'AH Gele uien, 1 kg', 'AH Gehakt met ui, ca. 120 g']],
			['bloem{500%g}', ['AH Luchtverfrisser bloemen, 250 ml', 'La Tua Farina Bloem voor pizzadeeg, 500 g']],
			['paprika{}', ['Croky Paprika, 200 g', 'Tuc paprika, 100 g', 'AH Paprika rood, per stuk']],
			['tomaat{}', ['AH Tomaten, 500 g', 'AH Kopsoep tomaat, 5 stuks', 'AH Tomaten gepeld, 400 g']],
			['tauge{}', ['AH Taugé, 125 g', 'AH Biologisch Taugé, 100 g']],
			['scharrelei{}', ['AH Scharreleieren, 12 stuks']],
			['druif{}', ['AH Rode druiven pitloos, 500 g']],
			['radijzen{}', ['AH Radijs, 200 g', 'AH Radijs, per bos']],
			['pinda{}', ["AH Gezouten pinda's, 300 g"]],
			['pinda’s{}', ["AH Gezouten pinda's, 300 g"]],
			['courgettes{}', ['AH Courgette, per stuk', 'AH Biologisch Courgette, per stuk']],
			['sjalot{}', ['AH Sjalotten, 500 g', 'Boursin Sjalot & bieslook, 150 g']],
			['laurierbladeren{}', ['Euroma Laurierblad vriesdroog, 9 g']],
			['aardappel (zoete){}', ['AH Oranje zoete aardappel, 1 kg', 'Aviko Zoete aardappel friet, 450 g']],
			['aard{}', []],
			['!{}', []]
		] as const) {
			expect(await proposalsFor(line), line).toEqual(expected);
		}
	});

	it('puts a name that ends with the ingredient and a comparable pack size first, and does not find a word in a similar word', async () => {
		expect(await foundIn('kaas{}', 'Kaas saus', 'Saus kaas')).toEqual(['Saus kaas, ', 'Kaas saus, ']);
		const packs = [
			{ n: 'Uien', l: 'wi1', s: '0 g' },
			{ n: 'Uien', l: 'wi2', s: '3 x 200 g' }
		];
		expect(await proposalsFor('uien{600%g}', '', packs)).toEqual(['Uien, 3 x 200 g', 'Uien, 0 g']);
		expect(await foundIn("pinda's{}", 'Pinda')).toEqual(['Pinda, ']);
		expect(await foundIn('prei{}', 'Pre', 'Prei')).toEqual(['Prei, ']);
		expect(await foundIn('eierenkoek{}', 'Eierkoek', 'Eieren')).toEqual([]);
		expect(await foundIn('ei{}', 'Ei', 'Ei', 'Ei', 'Ei', 'Ei')).toHaveLength(4);
	});

	it('proposes products also for an ingredient that the household never buys here, because a user can select it', async () => {
		const store = await setup({ 'config/sous.toml': ON, '.shopping-list': 'uien{}\n' });
		const proposals = [{ name: 'AH Gele uien' }, {}, {}, {}];
		const marked = await setNeverHere(store, withProducts(), alice, 'albert-heijn', 'uien', true);
		expect(marked.items).toMatchObject([{ product: null, neverHere: true, proposals }]);
		const unmarked = await setNeverHere(store, withProducts(), alice, 'albert-heijn', 'uien', false);
		expect(unmarked.items).toMatchObject([{ neverHere: false, proposals }]);
	});

	it('puts organic products first when the household prefers them, and gives the next best product when there is none', async () => {
		const organic = 'prefer_organic = true\n';
		expect(await proposalsFor('halfvolle melk{}', organic)).toEqual([
			'AH Biologisch Halfvolle melk, 1 l',
			'AH Halfvolle melk, 0,5 l',
			'AH Halfvolle melk, 1 l',
			'Campina Halfvolle melk, 1 l'
		]);
		expect(await proposalsFor('banaan{}', organic, [{ n: 'AH Bananen', l: 'wi1/x' }, ...ALBERT_HEIJN_PRODUCTS])).toEqual([
			'Arla Bio melk & AH Bio bananen pakket, per pakket',
			'AH Bananen, '
		]);
		expect(
			await proposalsFor('kaas{}', organic, [
				{ n: 'Kaas', l: 'wi1' },
				{ n: 'Oude biologische kaas', l: 'wi2' }
			])
		).toEqual(['Oude biologische kaas, ', 'Kaas, ']);
		expect(await proposalsFor('tomaten{}', organic)).toContain('AH Tomaten, 500 g');
	});

	it('keeps a confirmed match and shows its price, and makes the item new again when the product is gone', async () => {
		const store = await setup({
			'config/sous.toml': `${ON}prefer_organic = true\n`,
			'.shopping-list': 'halfvolle melk{1%l}\ntomaten{}\nuien{}\nei{}\n',
			'config/product-matches.toml': `[albert-heijn.ei]\n${matchText('97', '')}[albert-heijn."halfvolle melk"]\n${matchText('1525', 'pack_size = "1 l"\n')}[albert-heijn.uien]\n${matchText('99', 'pack_size = "1 l"\n')}[albert-heijn.tomaten]\n${matchText('98', 'from_address = true\n')}`
		});
		const { items } = await basketReview(store, withProducts(), 'albert-heijn');
		expect(items).toMatchObject([
			// The file had this product without a pack size.
			{ name: 'ei', product: null, goneProduct: 'Melk' },
			{ name: 'uien', product: null, goneProduct: 'Melk', proposals: [{ name: 'AH Gele uien' }, {}, {}, {}] },
			{ name: 'halfvolle melk', product: { id: '1525', name: 'Melk', packSize: '1 l', price: 1.29 }, goneProduct: null, proposals: [] },
			// The product of a pasted address that the file never had.
			{ name: 'tomaten', product: { id: '98', packSize: null }, goneProduct: null, proposals: [] }
		]);
		const withoutFile = await basketReview(store, NO_FILE, 'albert-heijn');
		expect(withoutFile).toMatchObject({ proposalProblem: 'No file', items: [{}, {}, {}, { product: { id: '99' }, goneProduct: null }] });
	});

	it('saves the name and the pack size of an accepted proposal, and of a pasted address that is in the file', async () => {
		const store = await setup({ 'config/sous.toml': ON });
		const sources = withProducts();
		const review = await acceptProduct(store, sources, alice, 'albert-heijn', 'milk', '1525');
		expect(review.items.at(-1)).toMatchObject({ key: 'milk', product: melk });
		expect(await store.readData('config/product-matches.toml')).toBe(savedText('1525', 'AH Halfvolle melk', '1 l'));

		await matchProduct(store, sources, alice, 'albert-heijn', 'milk', 'https://www.ah.nl/producten/product/wi4088/iets-anders');
		expect(await store.readData('config/product-matches.toml')).toBe(savedText('4088', 'AH Tomaten', '500 g'));

		for (const [key, id, status, message] of [
			['milk', '7', 404, 'Albert Heijn no longer has that product. Choose a different one.'],
			['bananas', '1525', 404, 'That item is no longer left to buy']
		] as const) {
			expect(await failure(acceptProduct(store, sources, alice, 'albert-heijn', key, id)), key).toMatchObject({ status, message });
		}
		expect(await failure(acceptProduct(store, NO_FILE, alice, 'albert-heijn', 'milk', '1525'))).toMatchObject({
			status: 502,
			message: 'No file'
		});
	});

	it('searches with the words of the user and gives at most 20 products', async () => {
		const store = await setup({ 'config/sous.toml': `${ON}prefer_organic = true\n` });
		const names = async (words: string, entries?: Entry[]) => {
			const { products } = await searchProducts(store, withProducts(entries), 'albert-heijn', 'eggs', words);
			return products.map((product) => product.name);
		};
		expect(await names('Eieren')).toEqual(['AH Biologisch Eieren S M L']);
		expect(await names('niets')).toEqual([]);
		expect(
			await names(
				'ei',
				Array.from({ length: 21 }, (_, index) => ({ n: 'Ei', l: `wi${String(index)}` }))
			)
		).toHaveLength(20);
		expect(await failure(searchProducts(store, NO_FILE, 'albert-heijn', 'eggs', 'ei'))).toMatchObject({ status: 502, message: 'No file' });
		expect(await failure(searchProducts(store, NO_FILE, 'albert-heijn', 'bananas', 'ei'))).toMatchObject({ status: 404 });
	});
});

function useClock() {
	vi.useFakeTimers({ toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
}

describe('product file', () => {
	const HOUR = 60 * 60 * 1000;
	const failed = 'Sous could not get the products of Albert Heijn: ';

	it('downloads the file one time for a review and a search, and again after 24 hours', async () => {
		useClock();
		const store = await setup({ 'config/sous.toml': ON });
		const sources = withProducts();
		await setSupermarket(store, alice, 'albert-heijn', false);
		expect(await failure(basketReview(store, sources, 'albert-heijn'))).toMatchObject({ status: 409 });
		await setSupermarket(store, alice, 'albert-heijn', true);
		expect(sources.fetchPage).not.toHaveBeenCalled();
		await Promise.all([basketReview(store, sources, 'albert-heijn'), basketReview(store, sources, 'albert-heijn')]);
		vi.advanceTimersByTime(24 * HOUR - 1);
		await searchProducts(store, sources, 'albert-heijn', 'milk', 'melk');
		expect(sources.fetchPage.mock.calls).toEqual([
			['https://raw.githubusercontent.com/supermarkt/checkjebon/main/data/supermarkets.json', 'application/json', 41_943_040]
		]);
		vi.advanceTimersByTime(1);
		await searchProducts(store, sources, 'albert-heijn', 'milk', 'melk');
		expect(sources.fetchPage).toHaveBeenCalledTimes(2);
	});

	it('uses the old copy when a download fails, says why when there is no copy, and tries again after 5 minutes', async () => {
		useClock();
		const store = await setup({ 'config/sous.toml': ON, '.shopping-list': 'milk{}\ntomaten{}\n' });
		const text = vi.fn<() => string>(() => {
			throw new Error('the site answered with HTTP 500');
		});
		const sources = sourcesFrom(text);
		const review = () => basketReview(store, sources, 'albert-heijn');
		const pasted = 'https://www.ah.nl/producten/product/wi1/melk';
		const problem = { proposalProblem: `${failed}the site answered with HTTP 500` };
		expect(await matchProduct(store, sources, alice, 'albert-heijn', 'milk', pasted)).toMatchObject({
			...problem,
			items: [{ product: null, proposals: [] }, { product: { name: 'Melk' } }]
		});
		text.mockReturnValue(fileText(ALBERT_HEIJN_PRODUCTS));
		vi.advanceTimersByTime(5 * 60_000 - 1);
		expect(await review()).toMatchObject(problem);
		expect(text).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(1);
		const good = { proposalProblem: null, items: [{ proposals: [{ name: 'AH Tomaten' }, {}, {}] }, {}] };
		expect(await review()).toMatchObject(good);

		text.mockImplementation(() => {
			throw new Error('offline');
		});
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		vi.advanceTimersByTime(24 * HOUR);
		expect(await review()).toMatchObject(good);
		expect(text).toHaveBeenCalledTimes(3);
		expect(warn.mock.calls).toEqual([[`${failed}offline. Sous uses the old copy.`]]);
		warn.mockRestore();
	});

	it('keeps the products that it can read, and refuses a file without products', async () => {
		const store = await setup({ 'config/sous.toml': ON });
		const sources = withProducts([
			null,
			'x',
			{ n: 'Ei', l: 1 },
			{ n: 1, l: 'wi1/ei' },
			{ n: 'Ei', l: 'ei-wi1' },
			{ n: 'Ei', l: 'wi5/ei', p: '1', s: '' }
		]);
		expect(await searchProducts(store, sources, 'albert-heijn', 'eggs', 'ei')).toEqual({
			products: [{ id: '5', name: 'Ei', packSize: null }]
		});
		for (const [text, message] of [
			[fileText([null]), 'the product file has no products of Albert Heijn'],
			['{"n":"ah"}', 'the product file has no products of Albert Heijn'],
			['[]', 'the product file has no products of Albert Heijn'],
			['[{"n":"ah","d":1}]', 'the product file has no products of Albert Heijn'],
			['<html>', /is not valid JSON/v]
		] as const) {
			const { proposalProblem } = await basketReview(
				store,
				sourcesFrom(() => text),
				'albert-heijn'
			);
			expect(proposalProblem, text).toContain(failed);
			expect(proposalProblem, text).toMatch(message);
		}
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
		expect(states(await basketReview(store, NO_FILE, 'albert-heijn'))).toEqual(unmarked);
		await setNeverHere(store, NO_FILE, alice, 'albert-heijn', 'milk', true);
		// A marked item needs no decision, so it does not go first.
		const marked = await setNeverHere(store, NO_FILE, alice, 'albert-heijn', 'eggs', true);
		expect(states(marked)).toEqual([
			['milk', true, 'Melk'],
			['eggs', true, undefined]
		]);
		expect(await basketReview(store, NO_FILE, 'albert-heijn')).toEqual(marked);
		expect(await store.readData(FILE)).toContain('\n[albert-heijn.milk]\nnever_here = true\n');

		await store.flush();
		expect(git(directoryOf(store), 'log', '-1', '--format=%an|%s').trim()).toBe(
			'Alice|Never buy milk at Albert Heijn; Never buy eggs at Albert Heijn'
		);

		expect(states(await setNeverHere(store, NO_FILE, alice, 'albert-heijn', 'eggs', false))).toEqual([
			['eggs', false, undefined],
			['milk', true, 'Melk']
		]);
		expect(states(await setNeverHere(store, NO_FILE, alice, 'albert-heijn', 'milk', false))).toEqual(unmarked);
		expect(await store.readData(FILE)).toBe(before);
		await store.flush();
		expect(git(directoryOf(store), 'log', '-1', '--format=%s').trim()).toBe(
			'Buy eggs at Albert Heijn again; Buy milk at Albert Heijn again'
		);
	});

	it('keeps a mark under a synonym when the user chooses a product, until the user removes it', async () => {
		const store = await setup({
			'config/sous.toml': ON,
			'.shopping-list': 'milk{1%l}\n',
			'config/aisle.conf': '[dairy]\nmilk|melk\n',
			[FILE]: '[albert-heijn.melk]\nnever_here = true\n'
		});
		const address = 'https://www.ah.nl/producten/product/wi1/melk';
		expect(states(await matchProduct(store, NO_FILE, alice, 'albert-heijn', 'milk', address))).toEqual([['milk', true, 'Melk']]);
		expect(states(await setNeverHere(store, NO_FILE, alice, 'albert-heijn', 'milk', false))).toEqual([['milk', false, 'Melk']]);
		expect(await store.readData(FILE)).toBe('[albert-heijn.milk]\nid = "1"\nname = "Melk"\nfrom_address = true\n');
	});
});

describe('fill basket', () => {
	it('makes links of at most 25 products, with one entry for the items of the same product', async () => {
		const linksFor = async (count: number) => {
			const store = await withItems(count);
			const items = reviewed(await basketReview(store, NO_FILE, 'albert-heijn'), (key) => [key.replace('item ', ''), 2]);
			const fill = (await fillBasket(store, NO_FILE, alice, 'albert-heijn', items)) as BasketFill;
			return fill.links.map(({ url, productIds }) => [url.match(/[&?]p=/gv)?.length, productIds.length]);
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
		const items = reviewed(await basketReview(store, NO_FILE, 'albert-heijn'), (key) => chosen.get(key) ?? [null, 1]);
		expect(await fillBasket(store, NO_FILE, alice, 'albert-heijn', items)).toEqual({
			links: [{ url: 'https://www.ah.nl/mijnlijst/add-multiple?p=58169:5&p=7%26x:1', productIds: ['58169', '7&x'] }]
		});
		const different = items.map((item) => (item.key === 'item 4' ? { ...item, packCount: 3 } : item));
		expect(await failure(fillBasket(store, NO_FILE, alice, 'albert-heijn', different))).toMatchObject({
			status: 400,
			message: 'Items with the same product must have the same "packCount"'
		});
	});

	it('refuses a fill after a change of the list, and does not care about the order of the items', async () => {
		const files = { 'config/sous.toml': ON, '.shopping-list': 'milk{1%l}\n./Pasta\n  ? parmesan{50%g}\n' };
		const store = await setup(files);
		const items = reviewed(await basketReview(store, NO_FILE, 'albert-heijn'), () => ['1', 1]);
		await expect(fillBasket(store, NO_FILE, alice, 'albert-heijn', items.toReversed())).resolves.toMatchObject({
			links: [{ productIds: ['1'] }]
		});
		for (const list of [
			files['.shopping-list'].replace('1%l', '2%l'),
			files['.shopping-list'].replace('50%g', '60%g'),
			`${files['.shopping-list']}bananas{6}\n`,
			files['.shopping-list'].replace('milk{1%l}\n', '')
		]) {
			const changed = await setup({ ...files, '.shopping-list': list });
			expect(await failure(fillBasket(changed, NO_FILE, alice, 'albert-heijn', items)), list).toMatchObject({
				status: 409,
				message: 'The shopping list changed after this review. Check the items again.'
			});
		}
	});

	it('refuses a fill without a product, and a supermarket that is off', async () => {
		const store = await withItems(1);
		const review = await basketReview(store, NO_FILE, 'albert-heijn');
		const none = reviewed(review, () => [null, 1]);
		expect(await failure(fillBasket(store, NO_FILE, alice, 'albert-heijn', none))).toMatchObject({
			status: 400,
			message: 'Select at least one item'
		});
		const off = await setup();
		expect(await failure(fillBasket(off, NO_FILE, alice, 'albert-heijn', none))).toMatchObject({ status: 409 });
	});
});

describe('confirm a fill', () => {
	it('puts the items in basket as the user, and the next review and fill have only what is still left to buy', async () => {
		const store = await setup({ 'config/sous.toml': ON, '.shopping-list': 'eggs{6}\nmilk{1%l}\n' });
		const items = [
			{ key: 'eggs', quantities: ['6'], optionalQuantities: [] },
			{ key: 'milk', quantities: ['1%l'], optionalQuantities: [] }
		];
		expect(await confirmFill(store, NO_FILE, alice, 'albert-heijn', items)).toMatchObject({ supermarket: albertHeijn, items: [] });
		expect(await store.readData('.shopping-in-basket')).toBe('+ albert-heijn milk{1%l}\n+ albert-heijn eggs{6}\n');

		const { entries } = await addLooseItems(store, alice, ['4 eggs']);
		expect(entries).toHaveLength(3);
		const review = await basketReview(store, NO_FILE, 'albert-heijn');
		expect(review.items).toMatchObject([{ key: 'eggs', quantities: [{ value: { value: 4 } }] }]);
		await expect(
			fillBasket(
				store,
				NO_FILE,
				alice,
				'albert-heijn',
				reviewed(review, () => ['1', 1])
			)
		).resolves.toMatchObject({ links: [{ productIds: ['1'] }] });

		const off = await setup();
		expect(await failure(confirmFill(off, NO_FILE, alice, 'albert-heijn', items))).toMatchObject({ status: 409 });
		expect(off.dataExists('.shopping-in-basket')).toBe(false);
	});
});
