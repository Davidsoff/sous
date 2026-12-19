import { beforeEach, describe, expect, it } from 'vitest';
import {
	aisleHeader,
	aisleNames,
	assignAisle,
	indexAisle,
	matchAisle,
	normalizeName,
	parseAisle,
	serializeAisle,
	stripComment,
	type AisleCategory,
	type AisleIndex
} from './aisle';

const config = `// In the order you walk the store
[produce]
tomatoes|tomato
basil|basil leaves // fresh, not dried
garlic

stray|

[dairy]
milk
# not a comment
`;

describe('parseAisle', () => {
	it('reads categories, synonyms and comments, skips lines without a name, and reads the comment, the header and the names of a line', () => {
		expect(parseAisle(config)).toEqual([
			{ name: 'produce', items: [['tomatoes', 'tomato'], ['basil', 'basil leaves'], ['garlic'], ['stray']] },
			{ name: 'dairy', items: [['milk'], ['# not a comment']] }
		]);
		for (const [text, expected] of [
			['salt\n[spices]\npepper', [{ name: 'spices', items: [['pepper']] }]],
			['[ bakery ]\r\nbread\r\n', [{ name: 'bakery', items: [['bread']] }]],
			['  [dairy] // cold\n  milk | whole milk  \n', [{ name: 'dairy', items: [['milk', 'whole milk']] }]],
			['[dairy]\nmilk [organic]\n[cheese] aged', [{ name: 'dairy', items: [['milk [organic]'], ['[cheese] aged']] }]],
			['[dairy]\n\n | \nmilk\n\n', [{ name: 'dairy', items: [['milk']] }]]
		] as const) {
			expect(parseAisle(text), text).toEqual(expected);
		}
		expect(stripComment('  basil // fresh  ')).toBe('basil');
		expect(stripComment('// only a comment')).toBe('');
		expect(stripComment(' garlic ')).toBe('garlic');
		expect(aisleHeader('[produce]')).toBe('produce');
		expect(aisleHeader('[ dairy ]')).toBe(' dairy ');
		expect(aisleHeader('[]')).toBe('');
		expect(aisleHeader('[produce')).toBeNull();
		expect(aisleHeader('x[produce]')).toBeNull();
		expect(aisleHeader('[produce]x')).toBeNull();
		expect(aisleNames(' tomatoes | tomato ')).toEqual(['tomatoes', 'tomato']);
		expect(aisleNames('stray|')).toEqual(['stray']);
		expect(aisleNames('')).toEqual([]);
	});
});

it('serializeAisle writes categories separated by blank lines, and nothing for no categories', () => {
	expect(serializeAisle(parseAisle('[a]\nx|y\n[b]\nz'))).toBe('[a]\nx|y\n\n[b]\nz\n');
	expect(serializeAisle([])).toBe('');
});

describe('normalizeName', () => {
	it('lowercases and collapses whitespace and underscores', () => {
		expect(normalizeName('  Olive_Oil ')).toBe('olive oil');
		expect(normalizeName('Basil   Leaves')).toBe('basil leaves');
	});
});

describe('matchAisle', () => {
	let index: AisleIndex;
	beforeEach(() => {
		index = indexAisle(parseAisle(config));
	});

	it('matches names and synonyms case-insensitively, else null', () => {
		expect(matchAisle(index, 'Tomato')).toEqual({ category: 'produce', commonName: 'tomatoes', categoryIndex: 0, itemIndex: 0 });
		expect(matchAisle(index, 'basil leaves')).toMatchObject({ commonName: 'basil', itemIndex: 1 });
		expect(matchAisle(index, 'milk')).toMatchObject({ category: 'dairy', categoryIndex: 1 });
		expect(matchAisle(index, 'saffron')).toBeNull();
	});

	it('keeps the first category for duplicates', () => {
		const dup = indexAisle(parseAisle('[a]\nsalt\n[b]\nsalt'));
		expect(matchAisle(dup, 'salt')?.category).toBe('a');
	});
});

describe('assignAisle', () => {
	let categories: AisleCategory[];
	beforeEach(() => {
		categories = parseAisle(config);
	});

	it('moves an ingredient with its synonyms, and does not change the input', () => {
		const result = assignAisle(categories, 'Tomato', 'dairy');
		expect(result.at(0)!.items).not.toContainEqual(['tomatoes', 'tomato']);
		expect(result.at(1)!.items).toContainEqual(['tomatoes', 'tomato']);
		expect(categories).toEqual(parseAisle(config));
	});

	it('creates a new category when needed', () => {
		const result = assignAisle(categories, 'saffron', ' spices ');
		expect(result.at(-1)).toEqual({ name: 'spices', items: [['saffron']] });
	});

	it('trims a new ingredient name and matches the category name loosely', () => {
		const result = assignAisle(categories, '  cream ', 'Dairy');
		expect(result.at(1)!.items.at(-1)).toEqual(['cream']);
		expect(result).toHaveLength(2);
	});
});
