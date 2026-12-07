import { describe, expect, it } from 'vitest';
import { isWebUrl } from './url';

describe('isWebUrl', () => {
	it('accepts only http and https addresses', () => {
		expect(isWebUrl('https://example.com/a')).toBe(true);
		expect(isWebUrl('https://example.com')).toBe(true);
		expect(isWebUrl('HTTP://example.com')).toBe(true);
		expect(isWebUrl('javascript:alert(1)')).toBe(false);
		expect(isWebUrl('ftp://example.com')).toBe(false);
		expect(isWebUrl('file:///etc/passwd')).toBe(false);
		expect(isWebUrl('see https://example.com')).toBe(false);
		expect(isWebUrl('https://')).toBe(false);
		expect(isWebUrl('Grandma')).toBe(false);
		expect(isWebUrl('')).toBe(false);
		expect(isWebUrl(null)).toBe(false);
	});
});
