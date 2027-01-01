import { describe, expect, it } from 'vitest';
import type { RecipeSummary } from '../cooklang/types';
import { allTags, filterRecipes, searchIndex, type LibraryFilter } from './search';

function recipe(path: string, extra: Partial<RecipeSummary> = {}): RecipeSummary {
	const parts = path.split('/');
	return {
		path,
		name: parts.at(-1)!,
		folder: parts.slice(0, -1).join('/'),
		title: parts.at(-1)!,
		description: null,
		tags: [],
		image: null,
		servings: null,
		yield: [],
		totalTime: null,
		course: null,
		cuisine: null,
		ingredients: [],
		hasErrors: false,
		...extra
	};
}

const recipes = [
	recipe('Mains/Pasta', { tags: ['Quick', 'italian'], totalTime: 20, ingredients: ['spaghetti', 'eggs'] }),
	recipe('Mains/Asian/Crème Brûlée Ramen', { totalTime: 45, cuisine: 'Japanese', ingredients: ['noodles'] }),
	recipe('Soup', { description: 'A warming broth', tags: ['quick'], course: 'Starter' }),
	recipe('Desserts/Brownies', { totalTime: 20 })
];

const base: LibraryFilter = { query: '', folder: null, tag: null, sort: 'title' };
const titles = (filter: Partial<LibraryFilter>) => filterRecipes(searchIndex(recipes), { ...base, ...filter }).map((r) => r.title);

describe('filterRecipes', () => {
	it('matches every word, ignoring case and accents', () => {
		expect(titles({ query: 'creme' })).toEqual(['Crème Brûlée Ramen']);
		expect(titles({ query: 'EGGS pasta' })).toEqual(['Pasta']);
		expect(titles({ query: 'eggs soup' })).toEqual([]);
		expect(titles({ query: 'warming' })).toEqual(['Soup']);
		expect(titles({ query: 'japanese' })).toEqual(['Crème Brûlée Ramen']);
		expect(titles({ query: 'starter' })).toEqual(['Soup']);
		expect(titles({ query: 'italian' })).toEqual(['Pasta']);
		expect(titles({ query: 'asian' })).toEqual(['Crème Brûlée Ramen']);
		expect(titles({ query: 'noodles' })).toEqual(['Crème Brûlée Ramen']);
		expect(titles({ query: 'Brownies' })).toEqual(['Brownies']);
		expect(titles({ query: '  eggs   pasta ' })).toEqual(['Pasta']);
		expect(titles({ query: 'soupa' })).toEqual([]);
	});
	it('filters by folder, including subfolders', () => {
		expect(titles({ folder: 'Mains' })).toEqual(['Crème Brûlée Ramen', 'Pasta']);
		expect(titles({ folder: 'Mains/Asian' })).toEqual(['Crème Brûlée Ramen']);
		expect(titles({ folder: 'Main' })).toEqual([]);
	});
	it('filters by tag', () => {
		expect(titles({ tag: 'QUICK' })).toEqual(['Pasta', 'Soup']);
		expect(titles({ tag: 'Italian' })).toEqual(['Pasta']);
	});
	it('sorts by time and by folder', () => {
		expect(titles({ sort: 'time' })).toEqual(['Brownies', 'Pasta', 'Crème Brûlée Ramen', 'Soup']);
		expect(titles({ sort: 'folder' })).toEqual(['Soup', 'Brownies', 'Pasta', 'Crème Brûlée Ramen']);
		const sameFolder = searchIndex([recipe('Mains/Stew'), recipe('Mains/Curry')]);
		expect(filterRecipes(sameFolder, { ...base, sort: 'folder' }).map((r) => r.title)).toEqual(['Curry', 'Stew']);
	});
});

describe('searchIndex', () => {
	it('folds the searchable text and the tags of each recipe once', () => {
		const index = searchIndex(recipes);
		const pasta = index.at(0);
		const ramen = index.at(1);
		expect(pasta).toEqual({ recipe: recipes[0], text: 'pasta\n\nmains\n\n\nquick\nitalian\nspaghetti\neggs', tags: ['quick', 'italian'] });
		expect(ramen?.text).toBe('creme brulee ramen\n\nmains/asian\n\njapanese\nnoodles');
	});
});

describe('allTags', () => {
	it('lists tags once, sorted', () => {
		expect(allTags(recipes)).toEqual(['italian', 'Quick']);
	});
});
