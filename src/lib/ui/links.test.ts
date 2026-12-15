import { describe, expect, it } from 'vitest';
import { cookUrl } from './links';

describe('cookUrl', () => {
	it('links to cook mode with the servings', () => {
		expect(cookUrl('Mains/Pasta al forno', 6)).toBe('/cook/Mains/Pasta%20al%20forno?servings=6');
		expect(cookUrl('Soup', null)).toBe('/cook/Soup');
	});
});
