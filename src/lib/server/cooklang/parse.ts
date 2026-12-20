import type {
	Cookware as RawCookware,
	Ingredient as RawIngredient,
	Item as RawItem,
	Number as RawNumber,
	Quantity as RawQuantity,
	ScaledRecipeWithReport,
	Value as RawValue
} from '@cooklang/cooklang/pkg/cooklang_wasm.js';
import { parseAmountText } from '../../cooklang/ingredient-line';
import { toSeconds } from '../../cooklang/units';
import { firstNumber } from '../../cooklang/quantity';
import type {
	ParsedRecipe,
	Quantity,
	QuantityValue,
	RecipeCookware,
	RecipeIngredient,
	RecipeMeta,
	RecipeTimer,
	Section,
	StepItem
} from '../../cooklang/types';
import { replaceTags } from '../import/html';
import { parseRaw, type RawParseResult } from './wasm';

function toNumber(raw: RawNumber): number {
	if (raw.type === 'regular') return raw.value;
	const { whole, num, den } = raw.value;
	return whole + (den === 0 ? 0 : num / den);
}

function toValue(raw: RawValue): QuantityValue {
	switch (raw.type) {
		case 'number': {
			return { kind: 'number', value: toNumber(raw.value) };
		}
		case 'range': {
			return { kind: 'range', start: toNumber(raw.value.start), end: toNumber(raw.value.end) };
		}
		case 'text': {
			return { kind: 'text', value: raw.value };
		}
	}
}

function toQuantity(raw: RawQuantity): Quantity {
	return { value: toValue(raw.value), unit: raw.unit, scalable: raw.scalable };
}

function toOptionalQuantity(raw: RawQuantity | null): Quantity | null {
	return raw ? toQuantity(raw) : null;
}

function hasModifier(modifiers: string | undefined, flag: string): boolean {
	return (modifiers ?? '').split('|').some((m) => m.trim() === flag);
}

export function referencePath(components: string[], name: string): string {
	return [...components, name].filter((part) => part !== '.' && part !== '').join('/');
}

function toIngredient(raw: RawIngredient): RecipeIngredient {
	return {
		name: raw.name,
		quantity: toOptionalQuantity(raw.quantity),
		note: raw.note,
		optional: hasModifier(raw.modifiers, 'OPT'),
		hidden: hasModifier(raw.modifiers, 'HIDDEN'),
		reference: raw.reference ? referencePath(raw.reference.components, raw.reference.name) : null,
		isReference: raw.relation.relation.type === 'reference'
	};
}

function toCookware(raw: RawCookware): RecipeCookware {
	return {
		name: raw.name,
		quantity: toOptionalQuantity(raw.quantity),
		note: raw.note,
		optional: hasModifier(raw.modifiers, 'OPT')
	};
}

function toTimer(raw: { name: string | null; quantity: RawQuantity | null }): RecipeTimer {
	const quantity = toOptionalQuantity(raw.quantity);
	const amount = quantity ? firstNumber(quantity.value) : null;
	return {
		name: raw.name,
		quantity,
		seconds: amount === null ? null : toSeconds(amount, quantity?.unit ?? null)
	};
}

function toItem(raw: RawItem, inline: RawQuantity[]): StepItem {
	switch (raw.type) {
		case 'text': {
			return { type: 'text', value: raw.value };
		}
		case 'ingredient':
		case 'cookware':
		case 'timer': {
			return { type: raw.type, index: raw.index };
		}
		case 'inlineQuantity': {
			const quantity = inline.at(raw.index);
			if (!quantity) throw new Error(`The recipe parser gave no inline quantity number ${String(raw.index)}.`);
			return { type: 'quantity', quantity: toQuantity(quantity) };
		}
	}
}

function asText(value: unknown): string | null {
	if (Array.isArray(value)) {
		const parts = value.map((item) => asText(item)).filter((v): v is string => v !== null);
		return parts.length > 0 ? parts.join(', ') : null;
	}
	if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') return null;
	const text = String(value).trim();
	return text === '' ? null : text;
}

function asList(value: unknown): string[] {
	if (Array.isArray(value)) return value.map((item) => asText(item)).filter((v): v is string => v !== null);
	const text = asText(value);
	return text
		? text
				.split(',')
				.map((part) => part.trim())
				.filter(Boolean)
		: [];
}

export function parseServings(value: unknown): { servings: number | null; label: string | null } {
	if (typeof value === 'number') return { servings: value > 0 ? value : null, label: null };
	const text = asText(value);
	if (!text) return { servings: null, label: null };
	const amount = /^\d+(?:[,.]\d+)?/v.exec(text)?.[0];
	if (amount === undefined) return { servings: null, label: text };
	const label = text.slice(amount.length).trimStart();
	// Like the old pattern `^(\d+…)\s*(.*)$`, a label with a line break gives no servings.
	if (/[\n\r\u{2028}\u{2029}]/v.test(label)) return { servings: null, label: text };
	const servings = Number(amount.replace(',', '.'));
	return { servings: servings > 0 ? servings : null, label: label || null };
}

function toMeta(raw: ScaledRecipeWithReport, amounts: Quantity[]): RecipeMeta {
	const m = raw.metadata;
	const {
		servings: mapServings,
		serves,
		image: mapImage,
		images: mapImages,
		picture,
		pictures
	} = raw.recipe.raw_metadata.map as Record<string, unknown>;
	const { servings, label } = parseServings(m.servings ?? mapServings ?? serves);
	let total: number | null = null;
	let prep: number | null = null;
	let cook: number | null = null;
	if (typeof m.time === 'number') {
		total = m.time;
	} else if (m.time) {
		prep = m.time.prep_time ?? null;
		cook = m.time.cook_time ?? null;
		total = prep === null && cook === null ? null : (prep ?? 0) + (cook ?? 0);
	}
	const images: unknown = m.images ?? mapImage ?? mapImages ?? picture ?? pictures;
	const image = asText(Array.isArray(images) ? images.at(0) : images);
	return {
		title: asText(m.title),
		description: asText(m.description),
		tags: m.tags ?? [],
		servings,
		servingsLabel: label,
		author: asText(m.author?.name ?? m.author?.url),
		sourceName: asText(m.source?.name),
		sourceUrl: asText(m.source?.url),
		course: asText(m.course),
		cuisine: asText(m.cuisine),
		difficulty: asText(m.difficulty),
		diet: asList(m.diet),
		time: { total, prep, cook },
		image,
		locale: m.locale ? m.locale.filter(Boolean).join('_') : null,
		yield: amounts,
		custom: m.custom as Record<string, unknown>
	};
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" } as const;

export function cleanReport(report: string): string[] {
	const text = replaceTags(report, '')
		.replaceAll(/&(?<name>amp|gt|lt|quot|#39|apos);/gv, (_, name: keyof typeof ENTITIES) => ENTITIES[name])
		.trim();
	return text ? [text] : [];
}

// The parser leaves a yield such as `500 g` out of the metadata, so Sous reads the raw value.
// The yield is readable when it has values, and each value is an amount with a number.
function parseYield(value: unknown): { amounts: Quantity[]; isReadable: boolean } {
	const values = Array.isArray(value) ? value : [value];
	const amounts = values
		.map((item) => parseAmountText(String(item)))
		.filter((amount): amount is Quantity => amount !== null && amount.value.kind !== 'text');
	return { amounts, isReadable: values.length > 0 && amounts.length === values.length };
}

// The parser reads `yield` as a number only, so it warns on a yield such as `500 g` that Sous reads.
function withoutYieldWarning(report: string[]): string[] {
	return report
		.map((text) => {
			return text
				.split(/\n(?=(?:Error|Warning):)/v)
				.filter((diagnostic) => !diagnostic.startsWith("Warning: Unsupported value for key: 'yield'\n"))
				.join('\n');
		})
		.filter(Boolean);
}

// Finds the next match at or after `from`. The calls must not go back, so the text is read once.
function forwardSearch(text: string, pattern: RegExp): (from: number) => number {
	let hit = -1;
	return (from) => {
		if (hit < from) {
			pattern.lastIndex = from;
			hit = pattern.exec(text)?.index ?? text.length;
		}
		return hit;
	};
}

// The parser traps on timers without an amount (`~rest{}`, `~{%min}`, `~rest.`), so those are shown as text.
// A timer has an amount when the next markup after `~` is `{`, and a digit follows before `}` or a new line.
export function hideTimersWithoutAmount(text: string): string {
	const nextMarkup = forwardSearch(text, /[\n#@\{\}~]/gv);
	const nextDigit = forwardSearch(text, /\d/gv);
	const nextClose = forwardSearch(text, /[\n\}]/gv);
	return text.replaceAll('~', (tilde, index: number) => {
		const brace = nextMarkup(index + 1);
		const hasAmount = text[brace] === '{' && nextDigit(brace + 1) < nextClose(brace + 1);
		return hasAmount ? tilde : '≈';
	});
}

function parseSafely(text: string): { raw: RawParseResult; warnings: string[] } {
	const attempts: [string, string[]][] = [
		[text, []],
		[hideTimersWithoutAmount(text), ['Some timers have no amount, so they are shown as text. Write them like ~rest{10%minutes}.']],
		[text.replaceAll('~', '≈'), ['The recipe parser failed on a timer, so all timers are shown as text.']],
		['', ['The recipe parser failed on this file. Check its syntax in the editor.']]
	];
	for (const [attempt, warnings] of attempts) {
		try {
			return { raw: parseRaw(attempt), warnings };
		} catch (error) {
			if (!(error instanceof WebAssembly.RuntimeError)) throw error;
		}
	}
	throw new Error('unreachable');
}

export function parserErrors(parsed: ParsedRecipe): string[] {
	return parsed.warnings.filter((w) => /\bError\b/v.test(w));
}

export function parseRecipe(text: string): ParsedRecipe {
	const { raw, warnings } = parseSafely(text);
	const sections: Section[] = raw.recipe.sections.map((section) => {
		return {
			name: section.name,
			content: section.content.map((content) => {
				return content.type === 'step'
					? {
							type: 'step' as const,
							step: { number: content.value.number, items: content.value.items.map((item) => toItem(item, raw.recipe.inline_quantities)) }
						}
					: { type: 'note' as const, text: content.value };
			})
		};
	});
	const { yield: yieldValue } = raw.recipe.raw_metadata.map as Record<string, unknown>;
	const parsedYield = parseYield(yieldValue);
	const meta = toMeta(raw, parsedYield.amounts);
	const report = cleanReport(raw.report);
	return {
		meta,
		ingredients: raw.recipe.ingredients.map((ingredient) => toIngredient(ingredient)),
		cookware: raw.recipe.cookware.map((cookware) => toCookware(cookware)),
		timers: raw.recipe.timers.map((timer) => toTimer(timer)),
		sections,
		warnings: [...warnings, ...(parsedYield.isReadable ? withoutYieldWarning(report) : report)]
	};
}
