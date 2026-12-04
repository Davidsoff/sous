import { describe, expect, it } from 'vitest';
import { findRecipe, findRecipeNode, isoMinutes } from './jsonld';

const page = (data: unknown, head = '') => `<html><head>${head}<script type="application/ld+json">${JSON.stringify(data)}</script></head></html>`;

describe('isoMinutes', () => {
	it.each([
		['PT20M', 20],
		['PT1H30M', 90],
		['P0DT1H0M', 60],
		['P1D', 1440],
		['PT90S', 2],
		['PT1.5H', 90],
		['pt5m', 5],
		['PT0M', null],
		['PT', null],
		['P', null],
		['20 minutes', null],
		[20, null]
	])('reads %j', (value, minutes) => {
		expect(isoMinutes(value)).toBe(minutes);
	});
});

describe('findRecipeNode', () => {
	it('looks through graphs and lists', () => {
		const recipe = { '@type': ['Thing', 'Recipe'], name: 'A' };
		expect(findRecipeNode({ '@graph': [{ '@type': 'WebPage' }, recipe] })).toBe(recipe);
		expect(findRecipeNode([{ '@type': 'WebPage', mainEntity: recipe }])).toBe(recipe);
		expect(findRecipeNode({ '@type': 'ItemList', itemListElement: [{ item: recipe }] })).toBe(recipe);
		expect(findRecipeNode({ '@type': 'http://schema.org/Recipe' })).toEqual({ '@type': 'http://schema.org/Recipe' });
		expect(findRecipeNode({ '@type': 'schema:Recipe' })).toEqual({ '@type': 'schema:Recipe' });
		expect(findRecipeNode({ '@type': 'RecipeCollection' })).toBeNull();
		expect(findRecipeNode('Recipe')).toBeNull();
		let deep: unknown = recipe;
		for (let i = 0; i < 8; i++) deep = { '@graph': [deep] };
		expect(findRecipeNode(deep)).toBeNull();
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
			servings: '4 pancakes',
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
			servings: '6',
			tags: ['a', 'b'],
			ingredients: ['salt'],
			sections: [{ name: null, steps: ['Step one.', 'Step two.', 'Step three.'] }]
		});
		expect(findRecipe(page({ '@type': 'Recipe', image: { contentUrl: 'https://x/y.png' }, recipeYield: ['x', 'serves 2'], recipeInstructions: [{ itemListElement: [{ name: 'Only a name' }] }, { description: 'desc' }, {}, 5] }), 'https://x/')).toMatchObject({
			image: 'https://x/y.png',
			servings: 'serves 2',
			ingredients: [],
			sections: [{ name: null, steps: ['Only a name', 'desc'] }]
		});
		expect(findRecipe(page({ '@type': 'Recipe', image: ['', { url: 'https://x/a.jpg' }], recipeYield: 'Some', url: 'http://[bad' }), 'https://x/')).toMatchObject({ image: 'https://x/a.jpg', servings: 'Some', sourceUrl: 'https://x/' });
		expect(findRecipe(page({ '@type': 'Recipe', image: 5, url: 'javascript:alert(1)', author: [null, { url: 'https://x/me' }] }), 'https://x/')).toMatchObject({ image: null, sourceUrl: 'https://x/', author: 'https://x/me', servings: null, title: null });
		expect(findRecipe(page({ '@type': 'Article' }), 'https://x/')).toBeNull();
		expect(findRecipe('<html></html>', 'https://x/')).toBeNull();
	});
});
