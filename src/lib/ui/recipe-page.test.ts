import { describe, expect, it, vi } from 'vitest';
import { parseRecipe } from '../server/cooklang/parse';
import type { RecipeMeta } from '../cooklang/types';
import {
	copyText,
	formatServings,
	loadUnitSystem,
	metaFacts,
	parseServings,
	didSaveUnitSystem,
	shareLink,
	shoppingBody,
	sourceInfo,
	stepGroups,
	UNIT_STORAGE_KEY,
	unitSystemFrom
} from './recipe-page';

function meta(overrides: Partial<RecipeMeta> = {}): RecipeMeta {
	return {
		title: null,
		description: null,
		tags: [],
		servings: null,
		servingsLabel: null,
		author: null,
		sourceName: null,
		sourceUrl: null,
		course: null,
		cuisine: null,
		difficulty: null,
		diet: [],
		time: { total: null, prep: null, cook: null },
		image: null,
		locale: null,
		custom: {},
		...overrides
	};
}

function memory(initial: Record<string, string> = {}) {
	const values = new Map(Object.entries(initial));
	return {
		values,
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => {
			values.set(key, value);
		}
	};
}

describe('unit system choice', () => {
	it('accepts only known systems', () => {
		expect(unitSystemFrom('metric')).toBe('metric');
		expect(unitSystemFrom('imperial')).toBe('imperial');
		expect(unitSystemFrom('original')).toBe('original');
		expect(unitSystemFrom('kelvin')).toBe('original');
		expect(unitSystemFrom(null)).toBe('original');
	});

	it('reads the saved choice and falls back when storage is missing or throws', () => {
		expect(loadUnitSystem(() => memory({ [UNIT_STORAGE_KEY]: 'imperial' }))).toBe('imperial');
		expect(loadUnitSystem(() => memory({ other: 'metric' }))).toBe('original');
		expect(loadUnitSystem(() => {})).toBe('original');
		expect(
			loadUnitSystem(() => {
				throw new Error('blocked');
			})
		).toBe('original');
		const broken = {
			getItem: () => {
				throw new Error('denied');
			},
			setItem: () => {}
		};
		expect(loadUnitSystem(() => broken)).toBe('original');
	});

	it('saves the choice and says when it could not', () => {
		const store = memory();
		expect(didSaveUnitSystem(() => store, 'metric')).toBe(true);
		expect(store.values.get(UNIT_STORAGE_KEY)).toBe('metric');
		expect(didSaveUnitSystem(() => {}, 'metric')).toBe(false);
		const full = {
			getItem: () => null,
			setItem: () => {
				throw new Error('quota');
			}
		};
		expect(didSaveUnitSystem(() => full, 'metric')).toBe(false);
	});
});

describe('parseServings', () => {
	it('takes positive numbers up to 1000', () => {
		expect(parseServings('4')).toBe(4);
		expect(parseServings('2.5')).toBe(2.5);
		expect(parseServings('1000')).toBe(1000);
		expect(parseServings('1001')).toBeNull();
		expect(parseServings('0')).toBeNull();
		expect(parseServings('-2')).toBeNull();
		expect(parseServings('many')).toBeNull();
		expect(parseServings('Infinity')).toBeNull();
		expect(parseServings('')).toBeNull();
		expect(parseServings(null)).toBeNull();
		expect(parseServings(undefined)).toBeNull();
	});
});

describe('shoppingBody', () => {
	it('builds the shopping body', () => {
		expect(shoppingBody('Soup', 2, 4)).toEqual({ action: 'add-recipes', recipes: [{ path: 'Soup', quantity: '4%servings' }] });
		expect(shoppingBody('Soup', null, 4)).toEqual({ action: 'add-recipes', recipes: [{ path: 'Soup', quantity: null }] });
	});
});

describe('metaFacts', () => {
	it('lists what the recipe says, in order', () => {
		const facts = metaFacts(
			meta({
				servingsLabel: 'portions',
				time: { prep: 15, cook: 90, total: 105 },
				course: 'Main',
				cuisine: 'Thai',
				difficulty: 'easy',
				diet: ['vegan', 'gluten-free'],
				author: 'Ada'
			}),
			4
		);
		expect(facts.map((f) => [f.key, f.label, f.value])).toEqual([
			['servings', 'Servings', '4 portions'],
			['prep', 'Prep', '15 min'],
			['cook', 'Cook', '1 h 30 min'],
			['total', 'Total', '1 h 45 min'],
			['course', 'Course', 'Main'],
			['cuisine', 'Cuisine', 'Thai'],
			['difficulty', 'Difficulty', 'easy'],
			['diet', 'Diet', 'vegan, gluten-free'],
			['author', 'Author', 'Ada']
		]);
	});

	it('leaves out what is missing', () => {
		expect(metaFacts(meta(), null)).toEqual([]);
		expect(metaFacts(meta({ servingsLabel: 'cups' }), null)).toEqual([]);
	});

	it('rounds scaled servings', () => {
		expect(formatServings(10 / 3, null)).toBe('3.33');
		expect(formatServings(2, 'loaves')).toBe('2 loaves');
	});
});

describe('source', () => {
	it('names the source and links it only when it is a web address', () => {
		expect(sourceInfo(meta({ sourceName: 'Grandma' }))).toEqual({ text: 'Grandma', href: null });
		expect(sourceInfo(meta({ sourceName: 'Serious Eats', sourceUrl: 'https://www.seriouseats.com/x' }))).toEqual({
			text: 'Serious Eats',
			href: 'https://www.seriouseats.com/x'
		});
		expect(sourceInfo(meta({ sourceUrl: 'https://www.seriouseats.com/x' }))).toEqual({
			text: 'seriouseats.com',
			href: 'https://www.seriouseats.com/x'
		});
		expect(sourceInfo(meta({ sourceUrl: 'https://mywww.example.com/x' }))).toEqual({
			text: 'mywww.example.com',
			href: 'https://mywww.example.com/x'
		});
		expect(sourceInfo(meta({ sourceUrl: 'the blue book' }))).toEqual({ text: 'the blue book', href: null });
		expect(sourceInfo(meta())).toBeNull();
	});
});

describe('sharing', () => {
	it('uses the share sheet when there is one', async () => {
		const share = vi.fn(async () => {});
		expect(await shareLink({ share }, 'Soup', 'https://sous.example/recipes/Soup')).toBe('shared');
		expect(share).toHaveBeenCalledWith({ title: 'Soup', url: 'https://sous.example/recipes/Soup' });
	});

	it('treats a closed share sheet as cancelled and passes other errors on', async () => {
		const abort = new DOMException('closed', 'AbortError');
		expect(
			await shareLink(
				{
					share: async () => {
						throw abort;
					}
				},
				'Soup',
				'u'
			)
		).toBe('cancelled');
		await expect(
			shareLink(
				{
					share: async () => {
						throw new Error('nope');
					}
				},
				'Soup',
				'u'
			)
		).rejects.toThrow('nope');
		await expect(
			shareLink(
				{
					share: async () => {
						// eslint-disable-next-line @typescript-eslint/only-throw-error -- the test checks that a thrown value that is not an Error passes through
						throw 'odd';
					}
				},
				'Soup',
				'u'
			)
		).rejects.toBe('odd');
	});

	it('copies the link without a share sheet', async () => {
		const writeText = vi.fn(async () => {});
		expect(await shareLink({ clipboard: { writeText } }, 'Soup', 'https://sous.example')).toBe('copied');
		expect(writeText).toHaveBeenCalledWith('https://sous.example');
	});

	it('says when copying is not possible', async () => {
		await expect(copyText({}, 'text')).rejects.toThrow('Copying isn’t available in this browser');
	});
});

describe('stepGroups', () => {
	it('numbers steps across sections and skips sections without steps', () => {
		const recipe = parseRecipe(`Boil @water{1%l}.

Salt it.

== Sauce ==

> Stir often.

Melt @butter{50%g}.

== Serve ==

> Just notes here.
`);
		const groups = stepGroups(recipe);
		expect(groups.map((g) => [g.key, g.name, g.start, g.steps.map((s) => s.number)])).toEqual([
			['section-0', null, 1, [1, 2]],
			['section-1', 'Sauce', 3, [3]]
		]);
		expect(groups.at(1)?.steps.at(0)?.notes).toEqual(['Stir often.']);
	});
});
