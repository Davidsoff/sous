import { describe, expect, it } from 'vitest';
import { findProductMatch, parseProductMatches, serializeProductMatch } from './product-matches';

const FILE = `[albert-heijn.courgette]
id = "58169"
name = "AH Courgette"

[albert-heijn."Halfvolle melk"]
id = "441199"
name = "AH Halfvolle melk"
pack_size = "1 l"

[jumbo.courgette]
id = "129"
name = "Jumbo Courgette"
`;

describe('product matches', () => {
	it('finds the first name that has a match, in the section of the supermarket only', () => {
		const matches = parseProductMatches(FILE, 'albert-heijn');
		const courgette = { id: '58169', name: 'AH Courgette', packSize: null };
		const milk = { id: '441199', name: 'AH Halfvolle melk', packSize: '1 l' };
		for (const [names, product] of [
			[['courgette', 'halfvolle melk'], courgette],
			[['zucchini', ' Courgette '], courgette],
			[['halfvolle_melk'], milk],
			[['zucchini'], null],
			[['constructor'], null]
		] as const) {
			expect(findProductMatch(matches, names), names.join(',')).toEqual(product && { product, isFromAddress: false });
		}
		expect(parseProductMatches('', 'albert-heijn').size).toBe(0);
	});

	it('refuses a file that is not TOML or has a wrong match, and names the match', () => {
		const wrong =
			/^the product match of "milk" at "albert-heijn" must have an "id" and a "name" as text, .* can be without "id" and "name"$/v;
		for (const [file, message] of [
			['[albert-heijn', /./v],
			['albert-heijn = 1\n', '"albert-heijn" must be a table of product matches'],
			['[albert-heijn]\nmilk = "441199"\n', wrong],
			['[albert-heijn.milk]\nid = 441199\nname = "Milk"\n', wrong],
			['[albert-heijn.milk]\nid = "441199"\n', wrong],
			['[albert-heijn.milk]\nid = "441199"\nname = "Milk"\npack_size = 1\n', wrong],
			['[albert-heijn.milk]\nid = "441199"\nname = "Milk"\nnever_here = "yes"\n', wrong],
			['[albert-heijn.milk]\nid = "441199"\nname = "Milk"\nfrom_address = "yes"\n', wrong],
			['[albert-heijn.milk]\nnever_here = false\n', wrong],
			['[albert-heijn.milk]\nnever_here = true\nid = "441199"\n', wrong],
			['[albert-heijn.milk]\nnever_here = true\nname = "Milk"\n', wrong]
		] as const) {
			expect(() => parseProductMatches(file, 'albert-heijn'), file).toThrow(message);
		}
	});

	it('writes one match, and keeps the other matches and the keys that it does not know', () => {
		const added = serializeProductMatch('', 'albert-heijn', 'Olive oil', {
			product: { id: '7', name: 'Olive "extra"', packSize: null },
			isFromAddress: false
		});
		expect(added).toBe('[albert-heijn."Olive oil"]\nid = "7"\nname = "Olive \\"extra\\""\n');
		// Two names that are the same to Sous: the last one counts, also for a change.
		const before = `${FILE}\n[albert-heijn."Olive  oil"]\nid = "1"\nname = "Old"\n\n[albert-heijn."olive oil"]\n`;
		const after = 'future = true\n';
		const current = `${before}id = "8"\nname = "Oil"\npack_size = "1 l"\nfrom_address = true\n${after}`;
		const changed = serializeProductMatch(current, 'albert-heijn', 'Olive_Oil', {
			product: { id: '7', name: 'Olive', packSize: null },
			isFromAddress: false
		});
		// smol-toml puts the matches of one supermarket together, so the match of Jumbo goes last.
		const jumbo = '\n[jumbo.courgette]\nid = "129"\nname = "Jumbo Courgette"\n';
		expect(changed).toBe(`${before.split(jumbo).join('')}id = "7"\nname = "Olive"\n${after}${jumbo}`);
		const match = { product: { id: '9', name: 'Odd', packSize: '2 stuks' }, isFromAddress: true };
		const odd = serializeProductMatch(FILE, 'albert-heijn', '__proto__', match);
		expect(findProductMatch(parseProductMatches(odd, 'albert-heijn'), ['__proto__'])).toEqual(match);
		expect(() => serializeProductMatch('albert-heijn = 1\n', 'albert-heijn', 'milk', match)).toThrow('must be a table');
	});
});
