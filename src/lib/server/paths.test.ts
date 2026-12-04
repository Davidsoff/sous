import { describe, expect, it } from 'vitest';
import { baseName, cleanPath, extensionForType, fileNameFor, folderOf, PathError, recipeFile, recipePath } from './paths';

describe('cleanPath', () => {
	it('normalises slashes and spaces', () => {
		expect(cleanPath(' /Mains/ Pasta /')).toBe('Mains/Pasta');
		expect(cleanPath('Soup')).toBe('Soup');
	});
	it.each([
		['', 'Path is empty'],
		['///', 'Path is empty'],
		['a//b', 'empty folder name'],
		['a/../b', '. or ..'],
		['./a', '. or ..'],
		['.git/config', 'Hidden'],
		['a/.shopping-list', 'Hidden'],
		['a\\b', 'not allowed'],
		['C:x', 'not allowed'],
		['a*', 'not allowed'],
		['a?', 'not allowed'],
		['a"b', 'not allowed'],
		['a<b', 'not allowed'],
		['a>b', 'not allowed'],
		['a|b', 'not allowed'],
		['a\nb', 'not allowed'],
		['a\u007fb', 'not allowed'],
		['x'.repeat(201), 'too long']
	])('refuses %j', (input, message) => {
		expect(() => cleanPath(input)).toThrow(PathError);
		expect(() => cleanPath(input)).toThrow(message);
	});
	it('accepts names up to 200 characters', () => {
		expect(cleanPath('x'.repeat(200))).toHaveLength(200);
	});
	it('names its error', () => {
		expect(new PathError('x').name).toBe('PathError');
	});
});

describe('recipe paths', () => {
	it('strips and adds the extension', () => {
		expect(recipePath('Mains/Pasta.cook')).toBe('Mains/Pasta');
		expect(recipePath('Mains/Pasta.COOK')).toBe('Mains/Pasta');
		expect(recipePath('Mains/Pasta.cookies')).toBe('Mains/Pasta.cookies');
		expect(recipeFile('Mains/Pasta')).toBe('Mains/Pasta.cook');
		expect(recipeFile('/Pasta.cook')).toBe('Pasta.cook');
	});
	it('splits folders and names', () => {
		expect(folderOf('a/b/c')).toBe('a/b');
		expect(folderOf('c')).toBe('');
		expect(baseName('a/b/c')).toBe('c');
		expect(baseName('c')).toBe('c');
	});
});

describe('fileNameFor', () => {
	it('makes a readable file name', () => {
		expect(fileNameFor('  Mac & Cheese: the "best"  ')).toBe('Mac & Cheese the best');
		expect(fileNameFor('a/b\\c')).toBe('a b c');
		expect(fileNameFor('...hidden')).toBe('hidden');
		expect(fileNameFor('Tab\there')).toBe('Tab here');
		expect(fileNameFor('')).toBe('Untitled recipe');
		expect(fileNameFor('///')).toBe('Untitled recipe');
		expect(fileNameFor(`${'a'.repeat(119)} b`)).toBe('a'.repeat(119));
		expect(fileNameFor('é')).toBe('é');
	});
});

describe('extensionForType', () => {
	it('maps image types', () => {
		expect(extensionForType('image/jpeg')).toBe('jpg');
		expect(extensionForType('IMAGE/JPG')).toBe('jpg');
		expect(extensionForType('image/png')).toBe('png');
		expect(extensionForType('image/webp')).toBe('webp');
		expect(extensionForType('image/heic')).toBe('heic');
		expect(extensionForType('image/gif')).toBeNull();
	});
});
