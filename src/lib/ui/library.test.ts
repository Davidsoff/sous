import { describe, expect, it } from 'vitest';
import {
	cardTags,
	countLabel,
	folderLabel,
	folderOptions,
	isFiltered,
	libraryHref,
	parseLibraryParameters as parseLibraryParameters,
	parseSort,
	SORT_OPTIONS,
	withCurrent
} from './library';
import type { LibraryFilter } from './search';

const none: LibraryFilter = { query: '', folder: null, tag: null, sort: 'title' };

describe('parseSort', () => {
	it('accepts the known orders and falls back to title', () => {
		expect(parseSort('time')).toBe('time');
		expect(parseSort('folder')).toBe('folder');
		expect(parseSort('title')).toBe('title');
		expect(parseSort('random')).toBe('title');
		expect(parseSort(null)).toBe('title');
		expect(parseSort(undefined)).toBe('title');
	});

	it('labels each order', () => {
		expect(SORT_OPTIONS).toEqual([
			{ value: 'title', label: 'Title' },
			{ value: 'time', label: 'Total time' },
			{ value: 'folder', label: 'Folder' }
		]);
	});
});

describe('parseLibraryParameters', () => {
	it('reads every filter from the query string', () => {
		expect(parseLibraryParameters(new URLSearchParams('q=pasta+bake&folder=Mains%2FPasta&tag=quick&sort=time'))).toEqual({
			query: 'pasta bake',
			folder: 'Mains/Pasta',
			tag: 'quick',
			sort: 'time'
		});
	});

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

	it('writes each filter, trimming the search and leaving out the default sort', () => {
		expect(libraryHref({ query: ' pasta bake ', folder: 'Mains/Pasta', tag: 'quick', sort: 'time' })).toBe(
			'/?q=pasta+bake&folder=Mains%2FPasta&tag=quick&sort=time'
		);
		expect(libraryHref({ ...none, tag: 'vegan' })).toBe('/?tag=vegan');
		expect(libraryHref({ ...none, folder: 'Soups' })).toBe('/?folder=Soups');
		expect(libraryHref({ ...none, sort: 'folder' })).toBe('/?sort=folder');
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
	it('shows a folder path with spaced slashes', () => {
		expect(folderLabel('Mains/Pasta/Fresh')).toBe('Mains / Pasta / Fresh');
		expect(folderLabel('Soups')).toBe('Soups');
	});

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

describe('cardTags', () => {
	it('keeps the first few tags and counts the rest', () => {
		expect(cardTags([])).toEqual({ shown: [], more: 0 });
		expect(cardTags(['a', 'b', 'c'])).toEqual({ shown: ['a', 'b', 'c'], more: 0 });
		expect(cardTags(['a', 'b', 'c', 'd', 'e'])).toEqual({ shown: ['a', 'b', 'c'], more: 2 });
		expect(cardTags(['a', 'b'], 1)).toEqual({ shown: ['a'], more: 1 });
	});
});
