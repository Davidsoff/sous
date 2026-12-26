import { describe, expect, it } from 'vitest';
import { expectLinear } from '../../../test/linear';
import { parseRecipe } from '../cooklang/parse';
import { findRecipe, findRecipeNode, isoMinutes } from './jsonld';
import { toCooklang } from './to-cooklang';

const page = (data: unknown, head = '') =>
	`<html><head>${head}<script type="application/ld+json">${JSON.stringify(data)}</script></head></html>`;

describe('isoMinutes', () => {
	it('reads ISO 8601 durations as minutes', () => {
		const cases: [unknown, number | null][] = [
			['PT20M', 20],
			['PT1H30M', 90],
			['P0DT1H0M', 60],
			['P1D', 1440],
			['PT90S', 2],
			['PT1.5H', 90],
			['pt5m', 5],
			[' PT5M ', 5],
			['P10D', 14_400],
			['P1.25D', 1800],
			['PT10H', 600],
			['PT1.25H', 75],
			['PT2.25M', 2],
			['PT90.25S', 2],
			['XPT5M', null],
			['PT5Mxyz', null],
			['PT0M', null],
			['PT', null],
			['P', null],
			['20 minutes', null],
			[20, null]
		];
		for (const [value, minutes] of cases) expect(isoMinutes(value), String(value)).toBe(minutes);
	});
});

describe('findRecipeNode', () => {
	it('looks through graphs and lists', () => {
		const recipe = { '@type': ['Thing', 'Recipe'], name: 'A' };
		expect(findRecipeNode({ '@graph': [{ '@type': 'WebPage' }, recipe] })).toBe(recipe);
		expect(findRecipeNode([{ '@type': 'WebPage', mainEntity: recipe }])).toBe(recipe);
		expect(findRecipeNode({ '@type': 'ItemList', itemListElement: [{ item: recipe }] })).toBe(recipe);
		expect(findRecipeNode({ '@type': 'https://schema.org/Recipe' })).toEqual({ '@type': 'https://schema.org/Recipe' });
		expect(findRecipeNode({ '@type': 'schema:Recipe' })).toEqual({ '@type': 'schema:Recipe' });
		// Like the old `.replace(/.*[/:]/, '')`, only the first line with a `/` or `:` loses its prefix.
		for (const type of ['a\nschema.org/Recipe', 'schema.org/Recipe\n', 'x/y\nz/Recipe', '\nRecipe']) {
			expect(findRecipeNode({ '@type': type }), type).toBeNull();
		}
		expect(findRecipeNode({ '@type': 'a/b:Recipe' })).toEqual({ '@type': 'a/b:Recipe' });
		expect(findRecipeNode({ '@type': 'a:b/Recipe' })).toEqual({ '@type': 'a:b/Recipe' });
		expectLinear((size) => findRecipeNode({ '@type': 'a'.repeat(size) }));
		expect(findRecipeNode({ '@type': 'RecipeCollection' })).toBeNull();
		expect(findRecipeNode('Recipe')).toBeNull();
		expect(findRecipeNode({ '@type': 'WebPage', mainEntityOfPage: recipe })).toBe(recipe);
		const wrap = (times: number) => {
			let deep: unknown = recipe;
			for (let index = 0; index < times; index++) deep = { '@graph': [deep] };
			return deep;
		};
		expect(findRecipeNode(wrap(3))).toBe(recipe);
		expect(findRecipeNode(wrap(4))).toBeNull();
	});
});

describe('findRecipe', () => {
	it('reads a typical recipe page', () => {
		const html = page(
			{
				'@context': 'https://schema.org',
				'@graph': [
					{ '@type': 'WebSite', name: 'Site' },
					{
						'@type': 'Recipe',
						name: 'Pancakes &amp; syrup',
						description: '<p>Fluffy.</p>',
						author: [{ '@type': 'Person', name: 'Jo' }],
						publisher: { name: 'Pub' },
						url: 'https://cook.example/pancakes',
						image: [{ '@type': 'ImageObject', url: '/img/p.jpg' }],
						recipeYield: ['4', '4 pancakes'],
						prepTime: 'PT10M',
						cookTime: 'PT20M',
						totalTime: 'PT30M',
						recipeCategory: ['Breakfast'],
						recipeCuisine: 'American',
						keywords: 'easy, quick, easy, ' + 'x'.repeat(41),
						recipeIngredient: ['200 g flour', '2 eggs', 3],
						recipeInstructions: [
							{ '@type': 'HowToStep', text: 'Mix the flour.' },
							{ '@type': 'HowToSection', name: 'Cooking', itemListElement: [{ '@type': 'HowToStep', text: 'Fry.' }, 'Serve.'] }
						]
					}
				]
			},
			'<meta property="og:site_name" content="Cook Example">'
		);
		expect(findRecipe(html, 'https://cook.example/pancakes?utm=1')).toEqual({
			title: 'Pancakes & syrup',
			description: 'Fluffy.',
			author: 'Jo',
			sourceName: 'Cook Example',
			sourceUrl: 'https://cook.example/pancakes',
			image: 'https://cook.example/img/p.jpg',
			servings: 4,
			yield: '4 pancakes',
			prepMinutes: 10,
			cookMinutes: 20,
			totalMinutes: 30,
			course: 'Breakfast',
			cuisine: 'American',
			tags: ['easy', 'quick'],
			ingredients: ['200 g flour', '2 eggs', '3'],
			sections: [
				{ name: null, steps: ['Mix the flour.'] },
				{ name: 'Cooking', steps: ['Fry.', 'Serve.'] }
			]
		});
	});

	it('copes with sparse and odd data', () => {
		const html = page(
			{
				'@type': 'Recipe',
				author: 'Sam',
				url: 'https://elsewhere.example/r',
				image: 'data:image/png;base64,xx',
				recipeYield: 6,
				keywords: ['a', 'b'],
				ingredients: ['salt'],
				recipeInstructions: '<p>Step one.</p><p>Step two.</p>\nStep three.'
			},
			'<meta property="og:title" content="From OG"><meta property="og:image" content="/og.jpg">'
		);
		expect(findRecipe(html, 'https://site.example/page')).toMatchObject({
			title: 'From OG',
			author: 'Sam',
			sourceName: null,
			sourceUrl: 'https://site.example/page',
			image: null,
			servings: 6,
			yield: null,
			tags: ['a', 'b'],
			ingredients: ['salt'],
			sections: [{ name: null, steps: ['Step one.', 'Step two.', 'Step three.'] }]
		});
		expect(
			findRecipe(
				page({
					'@type': 'Recipe',
					image: { contentUrl: 'https://x/y.png' },
					recipeYield: ['x', 'serves 2'],
					recipeInstructions: [{ itemListElement: [{ name: 'Only a name' }] }, { description: 'desc' }, {}, 5]
				}),
				'https://x/'
			)
		).toMatchObject({
			image: 'https://x/y.png',
			servings: 2,
			ingredients: [],
			sections: [{ name: null, steps: ['Only a name', 'desc'] }]
		});
		expect(
			findRecipe(
				page({ '@type': 'Recipe', image: ['', { url: 'https://x/a.jpg' }], recipeYield: 'Some', url: 'https://[bad' }),
				'https://x/'
			)
		).toMatchObject({ image: 'https://x/a.jpg', servings: null, yield: null, sourceUrl: 'https://x/' });
		expect(
			findRecipe(page({ '@type': 'Recipe', image: 5, url: 'javascript:alert(1)', author: [null, { url: 'https://x/me' }] }), 'https://x/')
		).toMatchObject({ image: null, sourceUrl: 'https://x/', author: 'https://x/me', servings: null, title: null });
		expect(findRecipe(page({ '@type': 'Recipe', image: 'https://[bad', url: 'https://[bad' }), 'https://x/')).toMatchObject({
			image: null,
			sourceUrl: 'https://x/'
		});
		expect(findRecipe(page({ '@type': 'Recipe', author: ['', {}], image: [' ', null] }), 'https://x/')).toMatchObject({
			author: null,
			image: null
		});
		expect(findRecipe(page({ '@type': 'Article' }), 'https://x/')).toBeNull();
		expect(findRecipe('<html></html>', 'https://x/')).toBeNull();
	});

	it('tells a number of servings from a different yield', () => {
		const cases: [unknown, number | null, string | null][] = [
			['2 servings', 2, null],
			[['2', '2 servings'], 2, null],
			['4-6 servings', 4, null],
			['4–6', 4, null],
			['Serves 4 to 6 people', 4, null],
			['1,5 porties', 1, null],
			['0,5 portie', 1, null],
			['Servings: 4', 4, null],
			['4 generous servings', 4, null],
			['4 pers.', 4, null],
			['Makes 12 cookies (serves 4)', 4, '12 cookies'],
			['12 cookies, 4 servings', 4, '12 cookies'],
			['10 cm cake, 8 servings', 8, '10 cm cake'],
			['12 cookies; 500 g', null, '12 cookies'],
			['12 cookies', null, '12 cookies'],
			['Makes 12 cookies', null, '12 cookies'],
			['500 g', null, '500 g'],
			[['12 cookies', '4 servings'], 4, '12 cookies'],
			['0 servings', null, null],
			['A dozen', null, null]
		];
		for (const [recipeYield, servings, amount] of cases) {
			const recipe = findRecipe(page({ '@type': 'Recipe', recipeYield }), 'https://x/')!;
			expect(recipe, JSON.stringify(recipeYield)).toMatchObject({ servings, yield: amount });
			expect(parseRecipe(toCooklang(recipe)).warnings, JSON.stringify(recipeYield)).toEqual([]);
		}
	});

	it('reads the shapes that real sites publish', () => {
		// Based on WordPress recipe plugins and Yoast graphs: ids, empty values, HTTP images, extra whitespace.
		const html = page({
			'@context': 'https://schema.org',
			'@graph': [
				{ '@type': 'Person', '@id': 'https://blog.example/#/schema/person/1', name: 'Ann' },
				{
					'@type': 'Recipe',
					name: 'Lentil soup',
					author: { '@id': 'https://blog.example/#/schema/person/1' },
					image: [' '.repeat(3), { '@id': 'http://blog.example/wp-content/soup.jpg' }],
					recipeYield: ['', 'Some', '6'],
					keywords: [
						'vegan, , quick,',
						{ '@type': 'DefinedTerm', name: 'soup' },
						'x'.repeat(40),
						'a1',
						'a2',
						'a3',
						'a4',
						'a5',
						'a6',
						'a7',
						'a8',
						'a9'
					],
					recipeIngredient: ['1 cup lentils', null, '', { text: 'not a string' }, '2 carrots'],
					recipeInstructions: [
						{ '@type': 'HowToSection', name: 'Prepare', itemListElement: [] },
						'Rinse the lentils.<br>Dice the carrots.<br/>Heat a pot.<br />Add everything.\n\nSimmer.',
						{ '@type': 'HowToSection', name: 'Serve' }
					]
				}
			]
		});
		expect(findRecipe(html, 'https://blog.example/soup')).toMatchObject({
			author: 'https://blog.example/#/schema/person/1',
			image: 'http://blog.example/wp-content/soup.jpg',
			servings: 6,
			yield: null,
			tags: ['vegan', 'quick', 'soup', 'x'.repeat(40), 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'],
			ingredients: ['1 cup lentils', '2 carrots'],
			sections: [{ name: null, steps: ['Rinse the lentils.', 'Dice the carrots.', 'Heat a pot.', 'Add everything.', 'Simmer.'] }]
		});
		const ogOnly = page(
			{ '@type': 'Recipe', name: 'Bread', recipeYield: [null, 'One loaf'] },
			'<meta property="og:image" content="https://blog.example/bread.jpg">'
		);
		expect(findRecipe(ogOnly, 'https://blog.example/bread')).toMatchObject({
			image: 'https://blog.example/bread.jpg',
			servings: null,
			yield: null
		});
	});
});
