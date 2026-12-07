import type {
	Cookware as RawCookware,
	Ingredient as RawIngredient,
	Item as RawItem,
	Number as RawNumber,
	Quantity as RawQuantity,
	ScaledRecipeWithReport,
	Value as RawValue
} from '@cooklang/cooklang/pkg/cooklang_wasm.js';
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

function toQuantity(raw: RawQuantity | null): Quantity | null {
	return raw ? { value: toValue(raw.value), unit: raw.unit, scalable: raw.scalable } : null;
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
		quantity: toQuantity(raw.quantity),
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
		quantity: toQuantity(raw.quantity),
		note: raw.note,
		optional: hasModifier(raw.modifiers, 'OPT')
	};
}

function toTimer(raw: { name: string | null; quantity: RawQuantity | null }): RecipeTimer {
	const quantity = toQuantity(raw.quantity);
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
			return { type: 'quantity', quantity: toQuantity(inline[raw.index])! };
		}
	}
}

function asText(value: unknown): string | null {
	// null is an object, so the object check below covers it.
	if (value === undefined) return null;
	if (Array.isArray(value)) {
		const parts = value.map(asText).filter((v): v is string => v !== null);
		return parts.length > 0 ? parts.join(', ') : null;
	}
	if (typeof value === 'object') return null;
	const text = String(value).trim();
	return text === '' ? null : text;
}

function asList(value: unknown): string[] {
	if (Array.isArray(value)) return value.map(asText).filter((v): v is string => v !== null);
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
	const match = /^(\d+(?:[,.]\d+)?)\s*(.*)$/.exec(text);
	if (!match) return { servings: null, label: text };
	const servings = Number(match[1].replace(',', '.'));
	return { servings: servings > 0 ? servings : null, label: match[2] || null };
}

function toMeta(raw: ScaledRecipeWithReport): RecipeMeta {
	const m = raw.metadata;
	const map = (raw.recipe.raw_metadata?.map ?? {}) as Record<string, unknown>;
	const { servings, label } = parseServings(m.servings ?? map.servings ?? map.serves);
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
	const images = m.images ?? map.image ?? map.images ?? map.picture ?? map.pictures;
	const image = Array.isArray(images) ? asText(images[0]) : asText(images);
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
		custom: (m.custom ?? {}) as Record<string, unknown>
	};
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" };

export function cleanReport(report: string): string[] {
	const text = report
		.replaceAll(/<[^>]*>/g, '')
		.replaceAll(/&(amp|gt|lt|quot|#39|apos);/g, (_, name: string) => ENTITIES[name])
		.trim();
	return text ? [text] : [];
}

// The parser traps on timers without an amount (`~rest{}`, `~{%min}`, `~rest.`), so those are shown as text.
const TIMER_WITHOUT_AMOUNT = /~(?![^\n#@{}~]*\{[^\n}]*\d)/g;

function parseSafely(text: string): { raw: RawParseResult; warnings: string[] } {
	const attempts: [string, string[]][] = [
		[text, []],
		[
			text.replaceAll(TIMER_WITHOUT_AMOUNT, '≈'),
			['Some timers have no amount, so they are shown as text. Write them like ~rest{10%minutes}.']
		],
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
	return parsed.warnings.filter((w) => /\bError\b/.test(w));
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
	return {
		meta: toMeta(raw),
		ingredients: raw.recipe.ingredients.map(toIngredient),
		cookware: raw.recipe.cookware.map(toCookware),
		timers: raw.recipe.timers.map(toTimer),
		sections,
		warnings: [...warnings, ...cleanReport(raw.report)]
	};
}
