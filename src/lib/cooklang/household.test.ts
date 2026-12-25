import { describe, expect, it } from 'vitest';
import { parseHouseholdSettings, serializeHouseholdSettings } from './household';

describe('household settings file', () => {
	it('reads each key, gives the default and the reason for a wrong value, and refuses text that is not TOML', () => {
		const defaults = { pantrySubtraction: 'show', supermarkets: [], preferOrganic: false };
		for (const [text, message] of [
			['pantry_subtraction = "hide"\n', 'pantry_subtraction is "hide", but it must be "show" or "subtract"'],
			['pantry_subtraction = true\n', 'pantry_subtraction is true, but it must be "show" or "subtract"'],
			['supermarkets = "albert-heijn"\n', 'supermarkets is "albert-heijn", but it must be a list of these names: "albert-heijn", "picnic"'],
			[
				'supermarkets = ["albert-heijn", "aldi"]\n',
				'supermarkets is ["albert-heijn","aldi"], but it must be a list of these names: "albert-heijn", "picnic"'
			],
			['prefer_organic = "yes"\n', 'prefer_organic is "yes", but it must be true or false']
		] as const) {
			const { settings, problems } = parseHouseholdSettings(`theme = "dark"\n${text}`);
			expect(settings, text).toEqual(defaults);
			expect(problems.values().toArray(), text).toEqual([message]);
		}
		expect(() => parseHouseholdSettings('pantry_subtraction = \n')).toThrow();
		for (const [text, settings] of [
			['', {}],
			['\n# no settings yet\n', {}],
			['theme = "dark"\n', {}],
			['pantry_subtraction = "subtract"\n', { pantrySubtraction: 'subtract' }],
			['pantry_subtraction = "show"\n', {}],
			['supermarkets = []\n', {}],
			['supermarkets = ["albert-heijn", "albert-heijn"]\n', { supermarkets: ['albert-heijn'] }],
			['prefer_organic = true\n', { preferOrganic: true }]
		] as const) {
			expect(parseHouseholdSettings(text), text).toEqual({ settings: { ...defaults, ...settings }, problems: new Map() });
		}
	});

	it('writes only the changed keys, and removes the list of supermarkets when no supermarket is on', () => {
		expect(serializeHouseholdSettings({ pantrySubtraction: 'subtract' }, '')).toBe('pantry_subtraction = "subtract"\n');
		const current = 'theme = "dark"\npantry_subtraction = "hide"\n';
		expect(serializeHouseholdSettings({ pantrySubtraction: 'show' }, current)).toBe('theme = "dark"\npantry_subtraction = "show"\n');
		const on = serializeHouseholdSettings({ supermarkets: ['albert-heijn'] }, current);
		expect(on).toBe(`${current}supermarkets = [ "albert-heijn" ]\n`);
		expect(serializeHouseholdSettings({ pantrySubtraction: 'show' }, on)).toContain('supermarkets = [ "albert-heijn" ]\n');
		expect(serializeHouseholdSettings({ supermarkets: [] }, on)).toBe(current);
		expect(serializeHouseholdSettings({ preferOrganic: false }, 'prefer_organic = true\n')).toBe('prefer_organic = false\n');
		expect(() => serializeHouseholdSettings({ pantrySubtraction: 'show' }, 'theme = ')).toThrow();
	});
});
