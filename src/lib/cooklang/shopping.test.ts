import { describe, expect, it } from 'vitest';
import { parseQuantity } from './quantity';
import { checkLine, compactChecked, parseChecked, parseShoppingList, serializeShoppingList, type ShoppingEntry, type ShoppingRef } from './shopping';

const spec = `./Plans/3 Day Plan I
  ./Breakfast/Mexican Style Burrito{2}
    ./Components/Guacamole{2}
    ./Components/Beans{2}
  ./Salads/Boring{2}
  ./Slowcooker/Slow-cooker beef stew{0.5}
olive oil{4%l}
salt
-- remember to check the pantry
`;

const selections = `./Breakfast/Eggs on toast{2}
  ? chilli flakes{2%pinch}
  ? ./sauces/chimichurri{2}
    ? parsley
  ./Components/Salsa{2}
./Salads/Boring{2}
	  indented free{1}
? top-level question
`;

const ref = (path: string, quantity: string | null, children: ShoppingEntry[] = [], extra: object = {}): ShoppingRef => ({
	kind: 'ref',
	path,
	quantity: parseQuantity(quantity),
	optional: false,
	selections: [],
	children: children as ShoppingRef[],
	...extra
});

describe('parseShoppingList', () => {
	it('reads the spec example', () => {
		expect(parseShoppingList(spec)).toEqual([
			ref('Plans/3 Day Plan I', null, [
				ref('Breakfast/Mexican Style Burrito', '2', [ref('Components/Guacamole', '2'), ref('Components/Beans', '2')]),
				ref('Salads/Boring', '2'),
				ref('Slowcooker/Slow-cooker beef stew', '0.5')
			]),
			{ kind: 'item', name: 'olive oil', quantity: parseQuantity('4%l') },
			{ kind: 'item', name: 'salt', quantity: null }
		]);
	});

	it('reads selection lines and optional references', () => {
		const entries = parseShoppingList(selections);
		expect(entries[0]).toEqual(
			ref(
				'Breakfast/Eggs on toast',
				'2',
				[
					ref('sauces/chimichurri', '2', [], { optional: true, selections: [{ name: 'parsley', quantity: null }] }),
					ref('Components/Salsa', '2')
				],
				{ selections: [{ name: 'chilli flakes', quantity: parseQuantity('2%pinch') }] }
			)
		);
		expect(entries.slice(1)).toEqual([
			ref('Salads/Boring', '2'),
			{ kind: 'item', name: 'indented free', quantity: parseQuantity('1') },
			{ kind: 'item', name: 'top-level question', quantity: null }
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
		const state = parseChecked('+ salt\n+ Avocados\n+ olive oil\n- avocados\n+ avocados\n- salt\nnonsense\n');
		expect([...state.entries()]).toEqual([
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
