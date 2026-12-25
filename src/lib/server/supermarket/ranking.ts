import { calculatePackCount } from '../../cooklang/pack-count';
import type { ShoppingItem } from '../../cooklang/shopping-view';
import type { Product } from '../../cooklang/supermarket';
import { fold } from '../../cooklang/text';

// The possible singular forms of a Dutch word, and the word itself: "tomaten" gives "tomaat". Some of them are no words.
function wordForms(word: string): string[] {
	const forms = [word];
	// "eieren", also in "scharreleieren", and "laurierbladeren".
	if (/(?:blad|ei)eren$/v.test(word)) forms.push(word.slice(0, -4));
	if (/[^s]s$/v.test(word)) forms.push(word.slice(0, -1));
	if (/.{2}en$/v.test(word)) {
		const stem = word.slice(0, -2);
		// "bollen" gives "bol", and "tomaten" gives "tomaat".
		const short = stem.replace(/(?<double>[^aeiou])\k<double>$/v, '$<double>');
		const long = stem.replace(/(?<![aeiou])(?<vowel>[aeou])(?=[^aeiou]$)/v, '$<vowel>$<vowel>');
		// "druiven" gives "druif", and "radijzen" gives "radijs".
		for (const form of [stem, short, long]) forms.push(form.replace(/v$/v, 'f').replace(/z$/v, 's'));
	}
	return forms;
}

// "Paprika's" gives "paprika". Any other sign separates two words.
function wordsOf(text: string): string[] {
	return fold(text)
		.replaceAll(/['’]s(?![\p{L}\p{N}])/gv, '')
		.split(/[^\p{L}\p{N}]+/v)
		.filter(Boolean);
}

// The words of a text, each with its forms.
function formsOf(text: string): Set<string>[] {
	return wordsOf(text).map((word) => new Set(wordForms(word)));
}

// Two words are the same when they share a form.
function hasWord(words: Set<string>[], wanted: Set<string>): boolean {
	return words.some((word) => !word.isDisjointFrom(wanted));
}

interface ProductName {
	words: Set<string>[];
	// The forms of all the words, for a fast check.
	forms: Set<string>;
}

const names = new WeakMap<Product, ProductName>();

// A review compares each product of a supermarket with each new item, so Sous reads each name one time only.
function nameOf(product: Product): ProductName {
	const known = names.get(product);
	if (known) return known;
	const words = formsOf(product.name);
	const name = { words, forms: new Set(words.flatMap((forms) => [...forms])) };
	names.set(product, name);
	return name;
}

interface Rank {
	product: Product;
	// Each number is better when it is lower.
	notOrganic: number;
	extraWords: number;
	notLast: number;
	notComparable: number;
}

// The first number that differs decides.
function compareRanks(a: Rank, b: Rank): number {
	return a.notOrganic - b.notOrganic || a.extraWords - b.extraWords || a.notLast - b.notLast || a.notComparable - b.notComparable;
}

const ORGANIC = new Set(['bio', 'biologisch', 'biologische']);

export interface ProductWish {
	// The name of the ingredient, or the search words of the user.
	words: string;
	// The pack size must compare with the amounts of this item.
	item: Pick<ShoppingItem, 'quantities' | 'optionalQuantities'>;
	isOrganicFirst: boolean;
}

// The products with each of the words in their name, the best one first. Equal products keep their order.
export function rankProducts(products: Iterable<Product>, { words, item, isOrganicFirst }: ProductWish): Product[] {
	const wanted = formsOf(words);
	const ingredientEnd = wanted.at(-1);
	if (!ingredientEnd) return [];
	const ranked: Rank[] = [];
	for (const product of products) {
		const name = nameOf(product);
		if (wanted.some((word) => word.isDisjointFrom(name.forms))) continue;
		const lastWord = name.words.slice(-1);
		const isOrganic = wordsOf(product.name).some((word) => ORGANIC.has(word));
		ranked.push({
			product,
			notOrganic: Number(isOrganicFirst && !isOrganic),
			extraWords: name.words.filter((word) => !hasWord(wanted, word)).length,
			notLast: Number(!hasWord(lastWord, ingredientEnd)),
			notComparable: Number(calculatePackCount(product.packSize, [item]) === null)
		});
	}
	return ranked.toSorted((a, b) => compareRanks(a, b)).map(({ product }) => product);
}
