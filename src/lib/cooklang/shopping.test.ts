import { describe, expect, it } from 'vitest';
import { parseQuantity } from './quantity';
import { checkLine, compactChecked, parseChecked, parseShoppingList, serializeShoppingList, type ShoppingReference } from './shopping';

const spec = [
	'./Plans/3 Day Plan I',
	'  ./Breakfast/Mexican Style Burrito{2}',
	'    ./Components/Guacamole{2}',
	'    ./Components/Beans{2}',
	'  ./Salads/Boring{2}',
	'  ./Slowcooker/Slow-cooker beef stew{0.5}',
	'olive oil{4%l}',
	'salt',
	'-- remember to check the pantry',
	''
].join('\n');

const selections = [
	'./Breakfast/Eggs on toast{2}',
	'  ? chilli flakes{2%pinch}',
	'  ? ./sauces/chimichurri{2}',
	'    ? parsley',
	'  ./Components/Salsa{2}',
	'./Salads/Boring{2}',
	'\t  indented free{1}',
	'? top-level question',
	''
].join('\n');

const ref = (path: string, quantity: string | null, options: Partial<ShoppingReference> = {}): ShoppingReference => {
	return {
		kind: 'ref',
		path,
		quantity: parseQuantity(quantity),
		optional: false,
		selections: [],
		children: [],
		...options
	};
};

describe('parseShoppingList', () => {
	it('reads the spec example', () => {
		const burrito = ref('Breakfast/Mexican Style Burrito', '2', {
			children: [ref('Components/Guacamole', '2'), ref('Components/Beans', '2')]
		});
		const plan = ref('Plans/3 Day Plan I', null, {
			children: [burrito, ref('Salads/Boring', '2'), ref('Slowcooker/Slow-cooker beef stew', '0.5')]
		});
		expect(parseShoppingList(spec)).toEqual([
			plan,
			{ kind: 'item', name: 'olive oil', quantity: parseQuantity('4%l') },
			{ kind: 'item', name: 'salt', quantity: null }
		]);
	});

	it('reads selection lines and optional references', () => {
		const entries = parseShoppingList(selections);
		expect(entries[0]).toEqual(
			ref('Breakfast/Eggs on toast', '2', {
				children: [
					ref('sauces/chimichurri', '2', { optional: true, selections: [{ name: 'parsley', quantity: null }] }),
					ref('Components/Salsa', '2')
				],
				selections: [{ name: 'chilli flakes', quantity: parseQuantity('2%pinch') }]
			})
		);
		expect(entries.slice(1)).toEqual([
			ref('Salads/Boring', '2'),
			{ kind: 'item', name: 'indented free', quantity: parseQuantity('1') },
			{ kind: 'item', name: 'top-level question', quantity: null }
		]);
	});

	it('keeps nesting across blank lines and reads tabs as two spaces', () => {
		const expected = [ref('a', null, { children: [ref('b', null), ref('c', null, { children: [ref('d', null, { optional: true })] })] })];
		expect(parseShoppingList('./a\n\n  ./b\n\t./c\n\t  ? ./d\n')).toEqual(expected);
	});

	it('reads an indented first line as a top-level entry', () => {
		expect(parseShoppingList('  ./orphan{1}\n  ? lonely')).toEqual([ref('orphan', '1'), { kind: 'item', name: 'lonely', quantity: null }]);
	});

	it('reads names, quantities and question marks strictly', () => {
		expect(parseShoppingList('olive oil {4%l}\npepper{1} ground\nwhat? nothing\n{2}\n./x\n  ?  ./y\n')).toEqual([
			{ kind: 'item', name: 'olive oil', quantity: parseQuantity('4%l') },
			{ kind: 'item', name: 'pepper{1} ground', quantity: null },
			{ kind: 'item', name: 'what? nothing', quantity: null },
			ref('x', null, { children: [ref('y', null, { optional: true })] })
		]);
	});

	it('reads empty text', () => {
		expect(parseShoppingList('\n\n')).toEqual([]);
	});
});

describe('serializeShoppingList', () => {
	it('round trips', () => {
		for (const text of [spec, selections]) {
			const entries = parseShoppingList(text);
			expect(parseShoppingList(serializeShoppingList(entries))).toEqual(entries);
		}
	});

	it('writes selections before children', () => {
		const text = serializeShoppingList(parseShoppingList(selections));
		expect(text.split('\n').slice(0, 5)).toEqual([
			'./Breakfast/Eggs on toast{2}',
			'  ? chilli flakes{2%pinch}',
			'  ? ./sauces/chimichurri{2}',
			'    ? parsley',
			'  ./Components/Salsa{2}'
		]);
	});

	it('writes nothing for an empty list', () => {
		expect(serializeShoppingList([])).toBe('');
	});
});

describe('checked log', () => {
	it('replays the log', () => {
		const state = parseChecked('  + salt\n+ Avocados\n+ olive oil\n- avocados\n+ avocados\n- salt\nnonsense\nx+ salt\n');
		expect([...state]).toEqual([
			['salt', false],
			['avocados', true],
			['olive oil', true]
		]);
	});

	it('writes lines', () => {
		expect(checkLine(' butter ', true)).toBe('+ butter\n');
		expect(checkLine('butter', false)).toBe('- butter\n');
	});

	it('compacts to checked items still on the list', () => {
		const state = parseChecked('+ salt\n+ avocados\n- butter\n+ gone\n');
		expect(compactChecked(state, ['Salt', 'Avocados', 'butter'])).toBe('+ salt\n+ avocados\n');
	});
});

const LONG = 50_000;

const isFast = (run: () => unknown): boolean => {
	const start = performance.now();
	run();
	return performance.now() - start < 100;
};

describe('lines with line breaks and white space', () => {
	it('keeps a name with a line break inside as text', () => {
		expect(parseShoppingList('a\u{2028}b{1}')).toEqual([{ kind: 'item', name: 'a\u{2028}b{1}', quantity: null }]);
		expect(parseShoppingList('a{1}\u{2028}')).toEqual([{ kind: 'item', name: 'a', quantity: parseQuantity('1') }]);
	});
	it('reads a sign with only white space as the empty name', () => {
		expect([...parseChecked('+  ')]).toEqual([['', true]]);
		expect([...parseChecked('+ ')]).toEqual([]);
		expect([...parseChecked('+ \r')]).toEqual([]);
		expect([...parseChecked('- a\u{2028}b')]).toEqual([]);
		expect([...parseChecked('- a \u{2028}')]).toEqual([['a', false]]);
	});
});

describe('linear time on long lines', () => {
	it('splits names and quantities', () => {
		expect(isFast(() => parseShoppingList(`a${'{'.repeat(LONG)}x`))).toBe(true);
		expect(isFast(() => parseShoppingList(`a${'{'.repeat(LONG)}}`))).toBe(true);
	});
	it('reads the check log', () => {
		expect(isFast(() => parseChecked(`+${' '.repeat(LONG)}\u{2028}`))).toBe(true);
		expect(isFast(() => parseChecked(`+ a${' '.repeat(LONG)}\u{2028}x`))).toBe(true);
	});
});

describe('strict lines', () => {
	it('needs a closing brace at the end, after the last opening brace', () => {
		expect(parseShoppingList('salt{1')).toEqual([{ kind: 'item', name: 'salt{1', quantity: null }]);
		expect(parseShoppingList('a{}{2}')).toEqual([{ kind: 'item', name: 'a{}', quantity: parseQuantity('2') }]);
	});
	it('needs a sign and white space in the check log', () => {
		expect([...parseChecked('x a\n+a')]).toEqual([]);
	});
});
