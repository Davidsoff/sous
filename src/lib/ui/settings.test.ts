import { describe, expect, it } from 'vitest';
import { aiModelText, aisleProblems, aislesSavedText, pendingText } from './settings';

describe('aisleProblems', () => {
	it('finds nothing wrong with a well-formed file, comments and blank lines', () => {
		expect(aisleProblems('// my aisles\n\n[Produce]\ntomato|tomatoes // fresh\n\r\n[Dairy]\nmilk\n|\n')).toEqual([]);
		expect(aisleProblems('')).toEqual([]);
		expect(aisleProblems('  [Produce]  \n  tomato')).toEqual([]);
	});

	it('reports ingredients above the first aisle', () => {
		expect(aisleProblems('salt\n[Spices]\npepper')).toEqual(['Line 1: "salt" is not under an aisle, so it is ignored.']);
	});

	it('reports an aisle without a name and keeps the previous aisle', () => {
		expect(aisleProblems('[Produce]\n[  ]\ntomato\n')).toEqual(['Line 2: the aisle has no name between [ and ].']);
		expect(aisleProblems('[]\nsalt')).toEqual([
			'Line 1: the aisle has no name between [ and ].',
			'Line 2: "salt" is not under an aisle, so it is ignored.'
		]);
	});

	it('reports half-written aisle headers on either side', () => {
		expect(aisleProblems('[Produce\ntomato')).toEqual([
			'Line 1: "[Produce" looks like an aisle but needs both [ and ].',
			'Line 2: "tomato" is not under an aisle, so it is ignored.'
		]);
		expect(aisleProblems('[Produce]\nDairy]')).toEqual(['Line 2: "Dairy]" looks like an aisle but needs both [ and ].']);
		expect(aisleProblems('[Produce]\nmilk [Dairy]')).toEqual(['Line 2: "milk [Dairy]" looks like an aisle but needs both [ and ].']);
		expect(aisleProblems('[Produce]\n[Dairy] milk')).toEqual(['Line 2: "[Dairy] milk" looks like an aisle but needs both [ and ].']);
	});

	it('reports an aisle written twice, whatever its spacing or case', () => {
		expect(aisleProblems('[Dry goods]\nrice\n[dry  GOODS]\npasta')).toEqual(['Line 3: [dry  GOODS] is already on line 1.']);
	});

	it('reports an ingredient or synonym listed twice and names the aisle that wins', () => {
		expect(aisleProblems('[Produce]\nScallion|spring onion\n[Asian]\nspring_onion | tofu\n')).toEqual([
			'Line 4: spring_onion is already in Produce; the first one wins.'
		]);
		expect(aisleProblems('[Produce]\ntomato\ntomato')).toEqual(['Line 3: tomato is already in Produce; the first one wins.']);
	});

	it('names the first aisle that held the ingredient, not the latest', () => {
		expect(aisleProblems('[A]\nx\n[B]\nx\n[C]\nx')).toEqual([
			'Line 4: x is already in A; the first one wins.',
			'Line 6: x is already in A; the first one wins.'
		]);
	});
});

describe('texts', () => {
	it('describes pending changes', () => {
		expect(pendingText(0)).toBe('None, everything is committed');
		expect(pendingText(1)).toBe('1 file waiting to be committed');
		expect(pendingText(3)).toBe('3 files waiting to be committed');
	});

	it('shows the AI model or how to turn AI import on', () => {
		expect(aiModelText('anthropic:claude')).toBe('anthropic:claude');
		expect(aiModelText(null)).toBe('Off. Set LLM_MODEL on the server to import recipes with AI.');
	});

	it('counts saved aisles', () => {
		expect(aislesSavedText(0)).toBe('Saved 0 aisles');
		expect(aislesSavedText(1)).toBe('Saved 1 aisle');
		expect(aislesSavedText(4)).toBe('Saved 4 aisles');
	});
});
