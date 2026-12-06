import { describe, expect, it } from 'vitest';
import { parseRecipe } from './cooklang/parse';
import { encodePath, isWebUrl, summarize } from './summary';

describe('summarize', () => {
	it('falls back to the file name and remote images', () => {
		const parsed = parseRecipe('---\nimage: https://x/y.jpg\n---\nAdd @salt, @-water{1%l}, @&salt{1}, @pepper.');
		const summary = summarize('Soups/Broth', parsed, null);
		expect(summary).toMatchObject({
			path: 'Soups/Broth',
			name: 'Broth',
			folder: 'Soups',
			title: 'Broth',
			image: 'https://x/y.jpg',
			ingredients: ['salt', 'pepper'],
			hasErrors: false
		});
		expect(summarize('A', parseRecipe('---\nimage: local.jpg\n---\nx'), null).image).toBeNull();
		expect(summarize('A', parsed, '/images/A.jpg').image).toBe('/images/A.jpg');
	});
	it('keeps only http and https photo links and flags parser errors', () => {
		const withImage = (image: string) => summarize('A', parseRecipe(`---\nimage: ${image}\n---\nx`), null).image;
		expect(withImage('http://x/y.jpg')).toBe('http://x/y.jpg');
		expect(withImage('HTTPS://x/y.jpg')).toBe('HTTPS://x/y.jpg');
		expect(withImage('ftp://x/y.jpg')).toBeNull();
		expect(withImage('see https://x/y.jpg')).toBeNull();
		const parsed = parseRecipe('x');
		expect(summarize('A', { ...parsed, warnings: ['Error: bad timer'] }, null).hasErrors).toBe(true);
		expect(summarize('A', { ...parsed, warnings: ['Warning: Errors ahead'] }, null).hasErrors).toBe(false);
	});
});

describe('encodePath', () => {
	it('encodes each part of a path for URLs', () => {
		expect(encodePath('Soups/Pea & Ham')).toBe('Soups/Pea%20%26%20Ham');
		expect(encodePath('a?b/c#d')).toBe('a%3Fb/c%23d');
	});
});

describe('isWebUrl', () => {
	it('accepts only http and https links', () => {
		expect(isWebUrl('https://x/y')).toBe(true);
		expect(isWebUrl('HTTP://x')).toBe(true);
		expect(isWebUrl('ftp://x')).toBe(false);
		expect(isWebUrl('see https://x')).toBe(false);
		expect(isWebUrl(null)).toBe(false);
	});
});
