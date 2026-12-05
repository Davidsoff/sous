import { formatDuration } from '../cooklang/quantity';
import type { ParsedRecipe, RecipeMeta, UnitSystem } from '../cooklang/types';
import { recipeUrl } from './api';
import { allSteps, type NumberedStep } from './recipe-view';

export const UNIT_SYSTEMS: readonly UnitSystem[] = ['original', 'metric', 'imperial'];
export const UNIT_STORAGE_KEY = 'sous:units';

export function unitSystemFrom(value: unknown): UnitSystem {
	return UNIT_SYSTEMS.includes(value as UnitSystem) ? (value as UnitSystem) : 'original';
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

// Storage can be missing or throw (private windows, blocked site data); the choice is only a convenience.
export function loadUnitSystem(storage: () => Store | undefined): UnitSystem {
	try {
		return unitSystemFrom(storage()?.getItem(UNIT_STORAGE_KEY));
	} catch {
		return 'original';
	}
}

export function saveUnitSystem(storage: () => Store | undefined, system: UnitSystem): boolean {
	try {
		const target = storage();
		if (!target) return false;
		target.setItem(UNIT_STORAGE_KEY, system);
		return true;
	} catch {
		return false;
	}
}

export function parseServings(text: string | null | undefined): number | null {
	if (!text) return null;
	const value = Number(text);
	if (!Number.isFinite(value) || value <= 0 || value > 1000) return null;
	return value;
}

export function cookUrl(path: string, servings: number | null): string {
	const url = recipeUrl(path, '/cook');
	return servings ? `${url}?servings=${servings}` : url;
}

/** The amount a shopping list or plan entry carries: a number of servings, when the recipe states its own. */
export function servingsQuantity(base: number | null, servings: number | null): string | null {
	if (!base || !servings || servings <= 0) return null;
	return `${servings}%servings`;
}

export function shoppingBody(path: string, base: number | null, servings: number | null) {
	return { action: 'add-recipes', recipes: [{ path, quantity: servingsQuantity(base, servings) }] };
}

export interface PlanChoice {
	date: string;
	label: string;
	servings: number | null;
}

export function planBody(path: string, base: number | null, choice: PlanChoice) {
	return {
		action: 'add',
		date: choice.date,
		label: choice.label.trim() || null,
		path,
		quantity: servingsQuantity(base, choice.servings)
	};
}

export function localIsoDate(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export interface MetaFact {
	key: string;
	label: string;
	value: string;
}

export function formatServings(servings: number, label: string | null): string {
	const amount = String(Math.round(servings * 100) / 100);
	return label ? `${amount} ${label}` : amount;
}

export function metaFacts(meta: RecipeMeta, servings: number | null): MetaFact[] {
	const facts: MetaFact[] = [];
	const add = (key: string, label: string, value: string | null) => {
		if (value) facts.push({ key, label, value });
	};
	add('servings', 'Servings', servings ? formatServings(servings, meta.servingsLabel) : null);
	add('prep', 'Prep', formatDuration(meta.time.prep));
	add('cook', 'Cook', formatDuration(meta.time.cook));
	add('total', 'Total', formatDuration(meta.time.total));
	add('course', 'Course', meta.course);
	add('cuisine', 'Cuisine', meta.cuisine);
	add('difficulty', 'Difficulty', meta.difficulty);
	add('diet', 'Diet', meta.diet.join(', '));
	add('author', 'Author', meta.author);
	return facts;
}

export function isWebUrl(value: string | null): value is string {
	if (!value) return false;
	try {
		const url = new URL(value);
		return url.protocol === 'http:' || url.protocol === 'https:';
	} catch {
		return false;
	}
}

export interface SourceInfo {
	text: string;
	href: string | null;
}

export function sourceInfo(meta: RecipeMeta): SourceInfo | null {
	const href = isWebUrl(meta.sourceUrl) ? meta.sourceUrl : null;
	if (meta.sourceName) return { text: meta.sourceName, href };
	if (href) return { text: new URL(href).hostname.replace(/^www\./, ''), href };
	return meta.sourceUrl ? { text: meta.sourceUrl, href: null } : null;
}

export interface Sharer {
	share?: (data: ShareData) => Promise<void>;
	clipboard?: { writeText: (text: string) => Promise<void> };
}

/** Shares through the system sheet when there is one, else copies the link. */
export async function shareLink(nav: Sharer, title: string, url: string): Promise<'shared' | 'copied' | 'cancelled'> {
	if (nav.share) {
		try {
			await nav.share({ title, url });
			return 'shared';
		} catch (error) {
			if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
			throw error;
		}
	}
	await copyText(nav, url);
	return 'copied';
}

export async function copyText(nav: Sharer, text: string): Promise<void> {
	if (!nav.clipboard) throw new Error('Copying isn’t available in this browser');
	await nav.clipboard.writeText(text);
}

export interface StepGroup {
	key: string;
	name: string | null;
	start: number;
	steps: Array<NumberedStep & { number: number }>;
}

/** Steps by section, numbered on from one section to the next. */
export function stepGroups(recipe: ParsedRecipe): StepGroup[] {
	const groups: StepGroup[] = [];
	let next = 1;
	recipe.sections.forEach((section, index) => {
		const steps = allSteps({ ...recipe, sections: [section] });
		if (steps.length === 0) return;
		groups.push({ key: `section-${index}`, name: section.name, start: next, steps: steps.map((step, i) => ({ ...step, number: next + i })) });
		next += steps.length;
	});
	return groups;
}
