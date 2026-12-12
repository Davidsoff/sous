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
	it('reads categories, synonyms and comments', () => {
		expect(parseAisle(config)).toEqual([
			{ name: 'produce', items: [['tomatoes', 'tomato'], ['basil', 'basil leaves'], ['garlic'], ['stray']] },
			{ name: 'dairy', items: [['milk'], ['# not a comment']] }
		]);
	});

	it('ignores lines before the first category', () => {
		expect(parseAisle('salt\n[spices]\npepper')).toEqual([{ name: 'spices', items: [['pepper']] }]);
	});

	it('reads Windows line endings and trims headers', () => {
		expect(parseAisle('[ bakery ]\r\nbread\r\n')).toEqual([{ name: 'bakery', items: [['bread']] }]);
	});

	it('trims spaces around headers, names and synonyms', () => {
		expect(parseAisle('  [dairy] // cold\n  milk | whole milk  \n')).toEqual([{ name: 'dairy', items: [['milk', 'whole milk']] }]);
	});

	it('reads brackets inside a line as an ingredient name', () => {
		expect(parseAisle('[dairy]\nmilk [organic]\n[cheese] aged')).toEqual([
			{ name: 'dairy', items: [['milk [organic]'], ['[cheese] aged']] }
		]);
	});

	it('skips blank lines and lines without a name', () => {
		expect(parseAisle('[dairy]\n\n | \nmilk\n\n')).toEqual([{ name: 'dairy', items: [['milk']] }]);
	});
});

describe('aisle.conf lines', () => {
	it('strips comments and spaces', () => {
		expect(stripComment('  basil // fresh  ')).toBe('basil');
		expect(stripComment('// only a comment')).toBe('');
		expect(stripComment(' garlic ')).toBe('garlic');
	});

	it('reads the text of a header', () => {
		expect(aisleHeader('[produce]')).toBe('produce');
		expect(aisleHeader('[ dairy ]')).toBe(' dairy ');
		expect(aisleHeader('[]')).toBe('');
		expect(aisleHeader('[produce')).toBeNull();
		expect(aisleHeader('x[produce]')).toBeNull();
		expect(aisleHeader('[produce]x')).toBeNull();
	});

	it('splits a line into names', () => {
		expect(aisleNames(' tomatoes | tomato ')).toEqual(['tomatoes', 'tomato']);
		expect(aisleNames('stray|')).toEqual(['stray']);
		expect(aisleNames('')).toEqual([]);
	});
});

describe('serializeAisle', () => {
	it('writes categories separated by blank lines', () => {
		const text = serializeAisle(parseAisle('[a]\nx|y\n[b]\nz'));
		expect(text).toBe('[a]\nx|y\n\n[b]\nz\n');
	});
	it('writes nothing for no categories', () => {
		expect(serializeAisle([])).toBe('');
	});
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

	it('matches names and synonyms case-insensitively', () => {
		expect(matchAisle(index, 'Tomato')).toEqual({ category: 'produce', commonName: 'tomatoes', categoryIndex: 0, itemIndex: 0 });
		expect(matchAisle(index, 'basil leaves')).toMatchObject({ commonName: 'basil', itemIndex: 1 });
		expect(matchAisle(index, 'milk')).toMatchObject({ category: 'dairy', categoryIndex: 1 });
	});

	it('returns null without a match', () => {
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

	it('moves an ingredient with its synonyms', () => {
		const result = assignAisle(categories, 'Tomato', 'dairy');
		expect(result.at(0)!.items).not.toContainEqual(['tomatoes', 'tomato']);
		expect(result.at(1)!.items).toContainEqual(['tomatoes', 'tomato']);
	});

	it('creates a new category when needed', () => {
		const result = assignAisle(categories, 'saffron', ' spices ');
		expect(result.at(-1)).toEqual({ name: 'spices', items: [['saffron']] });
	});

	it('trims a new ingredient name', () => {
		const result = assignAisle(categories, '  cream ', 'dairy');
		expect(result.at(1)!.items.at(-1)).toEqual(['cream']);
	});

	it('matches the category name loosely', () => {
		const result = assignAisle(categories, 'cream', 'Dairy');
		expect(result.at(1)!.items.at(-1)).toEqual(['cream']);
		expect(result).toHaveLength(2);
	});

	it('does not change the input', () => {
		assignAisle(categories, 'milk', 'produce');
		expect(categories.at(1)!.items[0]).toEqual(['milk']);
	});
});
