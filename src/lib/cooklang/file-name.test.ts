import { describe, expect, it } from 'vitest';
import { fileNameFor } from './file-name';

describe('fileNameFor', () => {
	it('makes a readable file name', () => {
		expect(fileNameFor('  Mac & Cheese: the "best"  ')).toBe('Mac & Cheese the best');
		expect(fileNameFor('a/b\\c')).toBe('a b c');
		expect(fileNameFor('...hidden')).toBe('hidden');
		expect(fileNameFor('Tab\there')).toBe('Tab here');
		expect(fileNameFor('')).toBe('Untitled recipe');
		expect(fileNameFor('///')).toBe('Untitled recipe');
		expect(fileNameFor(`${'a'.repeat(119)} b`)).toBe('a'.repeat(119));
		expect(fileNameFor(`  ${'a'.repeat(120)}`)).toBe('a'.repeat(120));
		expect(fileNameFor('Café')).toBe('Café');
		expect(fileNameFor('St. Clement')).toBe('St. Clement');
		expect(fileNameFor('é')).toBe('é');
	});
});
