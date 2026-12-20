import { describe, expect, it } from 'vitest';
import { baseName, cleanPath, folderOf, PathError, recipeFile, recipePath } from './paths';

describe('cleanPath', () => {
	it('normalises slashes and spaces', () => {
		expect(cleanPath(' /Mains/ Pasta /')).toBe('Mains/Pasta');
		expect(cleanPath('Soup')).toBe('Soup');
		expect(cleanPath('//Mains/Pasta//')).toBe('Mains/Pasta');
	});
	it('refuses empty, hidden, odd and long paths', () => {
		const cases = [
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
			['a\u{7F}b', 'not allowed'],
			['x'.repeat(201), 'too long']
		] as const;
		for (const [input, message] of cases) {
			expect(() => cleanPath(input), input).toThrow(PathError);
			expect(() => cleanPath(input), input).toThrow(message);
		}
	});
	it('accepts names up to 200 characters', () => {
		expect(cleanPath('x'.repeat(200))).toHaveLength(200);
	});
	it('names its error', () => {
		const error = new PathError('x');
		expect(error.name).toBe('PathError');
	});
});

describe('recipe paths', () => {
	it('strips and adds the extension, and splits folders and names', () => {
		expect(recipePath('Mains/Pasta.cook')).toBe('Mains/Pasta');
		expect(recipePath('Mains/Pasta.COOK')).toBe('Mains/Pasta');
		expect(recipePath('Mains/Pasta.cookies')).toBe('Mains/Pasta.cookies');
		expect(recipeFile('Mains/Pasta')).toBe('Mains/Pasta.cook');
		expect(recipeFile('/Pasta.cook')).toBe('Pasta.cook');
		expect(folderOf('a/b/c')).toBe('a/b');
		expect(folderOf('c')).toBe('');
		expect(baseName('a/b/c')).toBe('c');
		expect(baseName('c')).toBe('c');
	});
});
