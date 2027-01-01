import { groupsOf } from '../../cooklang/defined';
import { parseAmountText } from '../../cooklang/ingredient-line';
import { firstNumber } from '../../cooklang/quantity';
import { decodeEntities, jsonLdBlocks, metaContent, plainText } from './html';

interface ImportedSection {
	name: string | null;
	steps: string[];
}

export interface ImportedRecipe {
	title: string | null;
	description: string | null;
	author: string | null;
	sourceName: string | null;
	sourceUrl: string | null;
	image: string | null;
	servings: number | null;
	// The amount that the recipe makes, if the page gives an amount and not a number of people: "12 cookies".
	yield: string | null;
	prepMinutes: number | null;
	cookMinutes: number | null;
	totalMinutes: number | null;
	course: string | null;
	cuisine: string | null;
	tags: string[];
	ingredients: string[];
	sections: ImportedSection[];
}

type Node = Record<string, unknown>;

function isNode(value: unknown): value is Node {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function types(node: Node): string[] {
	const { '@type': type } = node;
	return (Array.isArray(type) ? type : [type]).filter((t): t is string => typeof t === 'string');
}

const LINE_BREAK = /[\n\r\u{2028}\u{2029}]/v;

// The same test as `type.replace(/.*[/:]/, '') === 'Recipe'`, in linear time. That replace keeps all line breaks.
function isRecipeType(type: string): boolean {
	return !LINE_BREAK.test(type) && type.slice(Math.max(type.lastIndexOf('/'), type.lastIndexOf(':')) + 1) === 'Recipe';
}

export function findRecipeNode(value: unknown, depth = 0): Node | null {
	if (depth > 6) return null;
	if (Array.isArray(value)) {
		for (const item of value) {
			const found = findRecipeNode(item, depth + 1);
			if (found) return found;
		}
		return null;
	}
	if (!isNode(value)) return null;
	if (types(value).some((t) => isRecipeType(t))) return value;
	for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item'] as const) {
		const found = findRecipeNode(value[key], depth + 1);
		if (found) return found;
	}
	return null;
}

function text(value: unknown): string | null {
	if (typeof value === 'number') return String(value);
	if (typeof value !== 'string') return null;
	return plainText(value) || null;
}

function first(value: unknown): string | null {
	if (Array.isArray(value)) {
		for (const item of value) {
			const found = first(item);
			if (found) return found;
		}
		return null;
	}
	if (!isNode(value)) return text(value);
	const { name, url, '@id': id } = value;
	return text(name) ?? text(url) ?? text(id);
}

function list(value: unknown): string[] {
	if (typeof value === 'string')
		return value
			.split(',')
			.map((v) => plainText(v))
			.filter(Boolean);
	if (Array.isArray(value)) return value.flatMap((item) => list(item));
	const single = first(value);
	return single ? [single] : [];
}

function absolute(url: string | null, base: string): string | null {
	if (!url) return null;
	const resolved = URL.parse(url, base);
	return resolved?.protocol === 'http:' || resolved?.protocol === 'https:' ? resolved.href : null;
}

function imageUrl(value: unknown): string | null {
	let item = value;
	while (isNode(item)) {
		const { url, contentUrl, '@id': id } = item;
		item = url ?? contentUrl ?? id;
	}
	if (typeof item === 'string') return decodeEntities(item.trim()) || null;
	if (!Array.isArray(item)) return null;
	for (const entry of item) {
		const found = imageUrl(entry);
		if (found) return found;
	}
	return null;
}

const AMOUNT = String.raw`\d+(?:\.\d+)?`;
const TIME = `t(?:(?<hours>${AMOUNT})h)?(?:(?<minutes>${AMOUNT})m)?(?:(?<seconds>${AMOUNT})s)?`;
const ISO_DURATION = new RegExp(`^p(?:(?<days>${AMOUNT})d)?(?:${TIME})?$`, 'iv');

// ISO 8601 durations like `PT1H30M` or `P0DT0H20M`.
export function isoMinutes(value: unknown): number | null {
	if (typeof value !== 'string') return null;
	const match = ISO_DURATION.exec(value.trim());
	if (!match) return null;
	const { days = '0', hours = '0', minutes = '0', seconds = '0' } = groupsOf(match);
	const total = Number(days) * 1440 + Number(hours) * 60 + Number(minutes) + Number(seconds) / 60;
	return total > 0 ? Math.round(total) : null;
}

const SERVINGS_WORD = /people|pers|portie|portion|serves|serving/iv;

// The parser accepts only whole servings. "4-6 servings" gives 4, and "Makes 12 cookies (serves 4)" gives 4 and "12 cookies".
function readYield(value: unknown): Pick<ImportedRecipe, 'servings' | 'yield'> {
	const result: Pick<ImportedRecipe, 'servings' | 'yield'> = { servings: null, yield: null };
	const options = Array.isArray(value) ? value : [value];
	const parts = options.flatMap((option) => (text(option) ?? '').split(/[\(\);]|, /v));
	for (const part of parts) {
		const start = part.search(/\d/v);
		const words = part.slice(start).trim();
		const amount = start === -1 ? null : parseAmountText(words);
		const number = amount && firstNumber(amount.value);
		if (!number) continue;
		if (amount.unit === null || SERVINGS_WORD.test(part)) result.servings ??= Math.max(1, Math.floor(number));
		else result.yield ??= words;
	}
	return result;
}

function itemList(node: Node): unknown {
	const { itemListElement } = node;
	return itemListElement;
}

function stepTexts(value: unknown): string[] {
	let item = value;
	while (isNode(item) && itemList(item) !== undefined) item = itemList(item);
	if (typeof item === 'string') {
		return item
			.split(/<\/p>|<br\s*\/?>|\n/iv)
			.map((line) => plainText(line))
			.filter(Boolean);
	}
	if (Array.isArray(item)) return item.flatMap((entry) => stepTexts(entry));
	if (isNode(item)) {
		const { text: body, description, name } = item;
		const step = text(body) ?? text(description) ?? text(name);
		return step ? [step] : [];
	}
	return [];
}

// Some sites nest the steps in lists of lists.
const NESTED_LIST_DEPTH = 2;

function sections(value: unknown): ImportedSection[] {
	const result: ImportedSection[] = [];
	const loose: string[] = [];
	const items = Array.isArray(value) ? value.flat(NESTED_LIST_DEPTH) : [value];
	for (const item of items) {
		if (isNode(item) && types(item).includes('HowToSection')) {
			const { name } = item;
			result.push({ name: null, steps: loose.splice(0) }, { name: text(name), steps: stepTexts(itemList(item)) });
		} else {
			loose.push(...stepTexts(item));
		}
	}
	result.push({ name: null, steps: loose });
	return result.filter((s) => s.steps.length > 0);
}

function hostOf(url: string): string {
	const parsed = new URL(url);
	return parsed.host;
}

function ingredientLines(node: Node): unknown[] {
	const { recipeIngredient, ingredients } = node;
	if (Array.isArray(recipeIngredient)) return recipeIngredient;
	return Array.isArray(ingredients) ? ingredients : [];
}

export function findRecipe(html: string, pageUrl: string): ImportedRecipe | null {
	const node = findRecipeNode(jsonLdBlocks(html));
	if (!node) return null;
	const ingredients = ingredientLines(node)
		.map((line) => text(line))
		.filter((v): v is string => v !== null);
	const {
		keywords: keywordList,
		url,
		name,
		description,
		author,
		publisher,
		image,
		recipeYield,
		yield: yields,
		prepTime,
		cookTime,
		totalTime,
		recipeCategory,
		recipeCuisine,
		recipeInstructions
	} = node;
	const keywords = [...new Set(list(keywordList).filter((k) => k.length <= 40))].slice(0, 12);
	const canonical = absolute(text(url), pageUrl);
	return {
		title: text(name) ?? metaContent(html, 'og:title'),
		description: text(description),
		author: first(author),
		sourceName: metaContent(html, 'og:site_name') ?? first(publisher),
		sourceUrl: canonical && hostOf(canonical) === hostOf(pageUrl) ? canonical : pageUrl,
		image: absolute(imageUrl(image) ?? metaContent(html, 'og:image'), pageUrl),
		...readYield(recipeYield ?? yields),
		prepMinutes: isoMinutes(prepTime),
		cookMinutes: isoMinutes(cookTime),
		totalMinutes: isoMinutes(totalTime),
		course: first(recipeCategory),
		cuisine: first(recipeCuisine),
		tags: keywords,
		ingredients,
		sections: sections(recipeInstructions)
	};
}
