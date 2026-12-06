import { describe, expect, it } from 'vitest';
import { parseRecipe } from '../cooklang/parse';
import { parseIngredientLine } from '../../cooklang/ingredient-line';
import type { ImportedRecipe } from './jsonld';
import { annotateSteps, escapeRegex, escapeStep, frontMatter, markTimers, nameVariants, toCooklang } from './to-cooklang';

const empty: ImportedRecipe = {
	title: null,
	description: null,
	author: null,
	sourceName: null,
	sourceUrl: null,
	image: null,
	servings: null,
	prepMinutes: null,
	cookMinutes: null,
	totalMinutes: null,
	course: null,
	cuisine: null,
	tags: [],
	ingredients: [],
	sections: []
};

describe('escapeRegex', () => {
	it('escapes every regex special character', () => {
		const special = '.*+?^${}()|[]\\';
		expect(escapeRegex(special)).toBe('\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\');
		expect(new RegExp(`^${escapeRegex(special)}$`).test(special)).toBe(true);
		expect(escapeRegex('a-b c')).toBe('a-b c');
	});
});

describe('escapeStep', () => {
	it('removes characters Cooklang would read as markup', () => {
		expect(escapeStep('  > Email me@x.com about #2 ~ {this} -- or [- that  ')).toBe('Email me at x.com about no. 2 ≈ (this) – or [ - that');
		expect(escapeStep('== Section')).toBe('Section');
		expect(escapeStep('Use # sign')).toBe('Use # sign');
		expect(escapeStep('Serve\n\n  hot @ once --- or cold')).toBe('Serve hot at once – or cold');
	});
});

describe('markTimers', () => {
	it('marks times', () => {
		expect(markTimers('Bake for 20-25 minutes, then rest 1 hour and 30 secs.')).toBe('Bake for ~{20-25%minutes}, then rest ~{1%hour} and ~{30%secs}.');
		expect(markTimers('Simmer 1,5 uur or 2 to 3 Mins')).toBe('Simmer ~{1.5%uur} or ~{2-3%mins}');
		expect(markTimers('Use 2 minutemen')).toBe('Use 2 minutemen');
		expect(markTimers('Bak 1,5-2,5 uur')).toBe('Bak ~{1.5-2.5%uur}');
	});
});

describe('nameVariants', () => {
	it('lists ways to mention an ingredient', () => {
		expect(nameVariants('large red onions')).toEqual(['large red onions', 'large red onion', 'red onions', 'onions', 'onion']);
		expect(nameVariants('berries')).toEqual(['berries', 'berry']);
		expect(nameVariants('tomatoes')).toEqual(['tomatoes', 'tomato']);
		expect(nameVariants('peaches')).toEqual(['peaches', 'peach']);
		expect(nameVariants('glass')).toEqual(['glass']);
		expect(nameVariants('egg')).toEqual(['egg']);
		expect(nameVariants('ox')).toEqual([]);
		expect(nameVariants('gas')).toEqual(['gas']);
		expect(nameVariants('a oil')).toEqual(['a oil', 'oil']);
		expect(nameVariants('')).toEqual([]);
		expect(nameVariants('  olive   oil ')).toEqual(['olive oil', 'oil']);
		expect(nameVariants('hot gas')).toEqual(['hot gas', 'gas']);
		expect(nameVariants('salt')).toEqual(['salt']);
		expect(nameVariants('brussels sprouts')).toEqual(['brussels sprouts', 'brussel sprout', 'sprouts', 'sprout']);
		expect(nameVariants('fiesta blend')).toEqual(['fiesta blend', 'blend']);
		expect(nameVariants('shoestring fries')).toEqual(['shoestring fries', 'shoestring fry', 'fries', 'fry']);
		// Endings only count at the end of a word.
		expect(nameVariants('cheshire')).toEqual(['cheshire']);
		expect(nameVariants('shesha')).toEqual(['shesha']);
		expect(nameVariants('assessor')).toEqual(['assessor']);
	});
});

describe('annotateSteps', () => {
	it('marks the first mention of each ingredient', () => {
		const ingredients = ['2 large onions, chopped', '1 tbsp olive oil', '1 tbsp oil', 'salt', 'cumin seeds'].map(parseIngredientLine);
		const { steps, unused } = annotateSteps(['Heat the olive oil, add the onions.', 'Cook ~{5%minutes} with more onion and Salt.', 'Done.'], ingredients);
		expect(steps).toEqual([
			'Heat the @olive oil{1%tbsp}, add the @large onions{2}(chopped).',
			'Cook ~{5%minutes} with more onion and @salt.',
			'Done.'
		]);
		expect(unused).toEqual([2, 4]);
	});
	it('leaves timers alone', () => {
		const { steps } = annotateSteps(['Wait ~{10%minutes}.'], [parseIngredientLine('mint')]);
		expect(steps).toEqual(['Wait ~{10%minutes}.']);
		const inside = annotateSteps(['Rest ~{10%minutes}.'], [parseIngredientLine('minutes')]);
		expect(inside).toEqual({ steps: ['Rest ~{10%minutes}.'], unused: [0] });
	});
	it('marks a later mention when the first one is inside a timer', () => {
		const { steps, unused } = annotateSteps(['Rest ~{10%minutes}, then count the minutes.', 'Add the minutes.'], [parseIngredientLine('minutes')]);
		expect(steps).toEqual(['Rest ~{10%minutes}, then count the @minutes.', 'Add the minutes.']);
		expect(unused).toEqual([]);
	});
	it('marks a shorter name at a later mention outside a longer name', () => {
		const ingredients = ['1 tbsp oil', '2 tbsp sesame oil'].map(parseIngredientLine);
		expect(annotateSteps(['Drizzle the sesame oil, then a little oil.'], ingredients)).toEqual({
			steps: ['Drizzle the @sesame oil{2%tbsp}, then a little @oil{1%tbsp}.'],
			unused: []
		});
	});
	it('marks words that touch a timer', () => {
		const ingredients = ['salt', 'pepper'].map(parseIngredientLine);
		expect(annotateSteps(['Stir ~{1%minute}salt, then pepper~{2%minutes}.'], ingredients).steps).toEqual(['Stir ~{1%minute}@salt, then @pepper~{2%minutes}.']);
	});
	it('prefers the longest ingredient name', () => {
		const ingredients = ['1 tbsp oil', '1 tsp sesame oil', '2 tbsp toasted sesame oil'].map(parseIngredientLine);
		expect(annotateSteps(['Drizzle the toasted sesame oil.'], ingredients)).toEqual({ steps: ['Drizzle the @toasted sesame oil{2%tbsp}.'], unused: [0, 1] });
	});
	it('matches names with regex characters', () => {
		const { steps } = annotateSteps(['Season with Mrs. Dash.'], [parseIngredientLine('1 tsp Mrs. Dash')]);
		expect(steps).toEqual(['Season with @Mrs. Dash{1%tsp}.']);
	});
});

describe('frontMatter', () => {
	it('writes only what is known', () => {
		expect(frontMatter(empty)).toBe('');
		expect(frontMatter({ ...empty, title: 'Soup', servings: '4', sourceUrl: 'https://x', totalMinutes: 30, tags: ['a'] })).toBe(
			'---\ntitle: Soup\nsource: https://x\nservings: 4\ntime: 30 minutes\ntags:\n  - a\n---\n\n'
		);
		expect(frontMatter({ ...empty, servings: '2 loaves', sourceUrl: 'https://x', sourceName: 'X', prepMinutes: 5, totalMinutes: 30, author: 'Jo', description: 'Nice', course: 'Main', cuisine: 'Thai' })).toBe(
			'---\ndescription: Nice\nauthor: Jo\nsource:\n  name: X\n  url: https://x\nservings: 2 loaves\nprep time: 5 minutes\ncourse: Main\ncuisine: Thai\n---\n\n'
		);
		expect(frontMatter({ ...empty, cookMinutes: 10, totalMinutes: 30 })).toBe('---\ncook time: 10 minutes\n---\n\n');
		expect(frontMatter({ ...empty, title: '', sourceName: 'X' })).toBe('');
	});
	it('keeps servings as a number only when it is one', () => {
		const servings = (value: string) => frontMatter({ ...empty, servings: value });
		expect(servings(' 12 ')).toBe('---\nservings: 12\n---\n\n');
		expect(servings('Serves 4')).toBe('---\nservings: Serves 4\n---\n\n');
	});
	it('does not fold long text', () => {
		const description = 'A slow Sunday stew of beef, red wine and root vegetables that feeds a crowd and tastes better the next day.';
		expect(frontMatter({ ...empty, description })).toBe(`---\ndescription: ${description}\n---\n\n`);
	});
});

describe('toCooklang', () => {
	it('writes a recipe Cooklang can read back', () => {
		const text = toCooklang({
			...empty,
			title: 'Pancakes',
			servings: '4',
			ingredients: ['For the batter:', '200 g flour', '2 eggs', '300 ml milk', 'butter, for frying'],
			sections: [
				{ name: null, steps: ['Whisk the flour, eggs and milk.', 'Rest for 30 minutes.'] },
				{ name: 'Fry = cook', steps: ['Fry in a pan.'] }
			]
		});
		expect(text).toBe(
			'---\ntitle: Pancakes\nservings: 4\n---\n\nGet ready: @butter(for frying).\n\nWhisk the @flour{200%g}, @eggs{2} and @milk{300%ml}.\n\nRest for ~{30%minutes}.\n\n== Fry cook ==\n\nFry in a pan.\n'
		);
		const parsed = parseRecipe(text);
		expect(parsed.ingredients.map((i) => i.name)).toEqual(['butter', 'flour', 'eggs', 'milk']);
		expect(parsed.timers[0].seconds).toBe(1800);
		expect(parsed.warnings).toEqual([]);
	});
	it('drops headings, empty steps and markup from sections', () => {
		const text = toCooklang({
			...empty,
			ingredients: ['For the dressing of the salad:', 'For the  dressing of the salad:', 'Salt: to taste', 'Pepper and more spices to finish the dish:', 'For the sauce: ', '1 lemon'],
			sections: [{ name: 'Dressing=sauce', steps: ['  ', '> ', 'Whisk.'] }]
		});
		expect(text).toBe('Get ready: @Salt(to taste), @Pepper and more spices to finish the dish{}, @lemon{1}.\n\n== Dressing sauce ==\n\nWhisk.\n');
	});
	it('handles a recipe without ingredients or steps', () => {
		expect(toCooklang(empty)).toBe('\n');
	});
});
