import { describe, expect, it } from 'vitest';
import { cookUrl, isWebUrl, withServings } from './links';

describe('withServings', () => {
	it('adds the servings only when there are some', () => {
		expect(withServings('/cook/Soup', 6)).toBe('/cook/Soup?servings=6');
		expect(withServings('/cook/Soup', null)).toBe('/cook/Soup');
		expect(withServings('/cook/Soup', 0)).toBe('/cook/Soup');
	});
});

describe('cookUrl', () => {
	it('links to cook mode with the servings', () => {
		expect(cookUrl('Mains/Pasta al forno', 6)).toBe('/cook/Mains/Pasta%20al%20forno?servings=6');
		expect(cookUrl('Soup', null)).toBe('/cook/Soup');
	});
});

describe('isWebUrl', () => {
	it('accepts only http and https addresses', () => {
		expect(isWebUrl('https://example.com/a')).toBe(true);
		expect(isWebUrl('http://example.com')).toBe(true);
		expect(isWebUrl('javascript:alert(1)')).toBe(false);
		expect(isWebUrl('ftp://example.com')).toBe(false);
		expect(isWebUrl('Grandma')).toBe(false);
		expect(isWebUrl(null)).toBe(false);
		expect(isWebUrl('')).toBe(false);
	});
});
