import { describe, expect, it } from 'vitest';
import {
	countLabel,
	folderOptions,
	groupByFolder,
	isFiltered,
	libraryHref,
	parseLibraryParameters as parseLibraryParameters,
	withCurrent
} from './library';
import type { LibraryFilter } from './search';

const none: LibraryFilter = { query: '', folder: null, tag: null, sort: 'title' };

describe('parseLibraryParameters', () => {
	it('treats missing and empty values as no filter', () => {
		expect(parseLibraryParameters(new URLSearchParams(''))).toEqual(none);
		expect(parseLibraryParameters(new URLSearchParams('q=&folder=&tag=&sort=nope'))).toEqual(none);
	});
});

describe('libraryHref', () => {
	it('is the bare page without filters', () => {
		expect(libraryHref(none)).toBe('/');
		expect(libraryHref({ ...none, query: ' '.repeat(3) })).toBe('/');
	});

	it('round-trips through parseLibraryParameters', () => {
		const filter: LibraryFilter = { query: 'crème', folder: 'A/B', tag: 'x y', sort: 'folder' };
		const url = new URL(libraryHref(filter), 'https://sous.example');
		expect(parseLibraryParameters(url.searchParams)).toEqual(filter);
	});
});

describe('isFiltered', () => {
	it('is true for any search, folder or tag, but not for sorting', () => {
		expect(isFiltered(none)).toBe(false);
		expect(isFiltered({ ...none, sort: 'time' })).toBe(false);
		expect(isFiltered({ ...none, query: '  ' })).toBe(false);
		expect(isFiltered({ ...none, query: 'a' })).toBe(true);
		expect(isFiltered({ ...none, folder: 'Mains' })).toBe(true);
		expect(isFiltered({ ...none, tag: 'quick' })).toBe(true);
	});
});

describe('folders', () => {
	it('adds a current value that is missing, in order', () => {
		const list = ['Bread', 'Soups'];
		expect(withCurrent(list, null)).toBe(list);
		expect(withCurrent(list, 'Soups')).toBe(list);
		expect(withCurrent(list, 'Cakes')).toEqual(['Bread', 'Cakes', 'Soups']);
		expect(list).toEqual(['Bread', 'Soups']);
	});

	it('splits nested folders into parent and name', () => {
		expect(folderOptions(['Mains', 'Mains/Pasta', 'Mains/Pasta/Fresh'], 'Old')).toEqual([
			{ value: 'Mains', label: 'Mains', parent: null, name: 'Mains' },
			{ value: 'Mains/Pasta', label: 'Mains / Pasta', parent: 'Mains', name: 'Pasta' },
			{ value: 'Mains/Pasta/Fresh', label: 'Mains / Pasta / Fresh', parent: 'Mains / Pasta', name: 'Fresh' },
			{ value: 'Old', label: 'Old', parent: null, name: 'Old' }
		]);
	});
});

describe('countLabel', () => {
	it('counts all recipes or the matches out of all', () => {
		expect(countLabel(1, 1)).toBe('1 recipe');
		expect(countLabel(12, 12)).toBe('12 recipes');
		expect(countLabel(0, 1)).toBe('0 of 1 recipe');
		expect(countLabel(3, 12)).toBe('3 of 12 recipes');
	});
});

describe('groupByFolder', () => {
	it('puts the folders in order, the top folder first, and keeps the order of the recipes in each folder', () => {
		const paths = ['Soups/Leek', 'Toast', 'Mains/Pasta/Ziti', 'Bread/Rye', 'Bagel', 'Mains/Stew', 'Mains/Chilli'];
		const recipes = paths.map((path) => ({ path, folder: path.split('/').slice(0, -1).join('/') }));
		expect(groupByFolder(recipes).map(({ folder, label, recipes: list }) => [folder, label, list.map(({ path }) => path)])).toEqual([
			['', 'Top folder', ['Toast', 'Bagel']],
			['Bread', 'Bread', ['Bread/Rye']],
			['Mains', 'Mains', ['Mains/Stew', 'Mains/Chilli']],
			['Mains/Pasta', 'Mains / Pasta', ['Mains/Pasta/Ziti']],
			['Soups', 'Soups', ['Soups/Leek']]
		]);
	});
});
