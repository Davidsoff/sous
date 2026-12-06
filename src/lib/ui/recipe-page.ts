import { formatDuration } from '../cooklang/quantity';
import type { ParsedRecipe, RecipeMeta, UnitSystem } from '../cooklang/types';
import { isAbort } from './import';
import { isWebUrl } from './links';
import { servingsQuantity } from './plan';
import { allSteps, type NumberedStep } from './recipe-view';

// The recipe page imports cookUrl from here.
export { cookUrl } from './links';

export const UNIT_SYSTEMS: readonly UnitSystem[] = ['original', 'metric', 'imperial'];
export const UNIT_STORAGE_KEY = 'sous:units';

export function unitSystemFrom(value: unknown): UnitSystem {
	return UNIT_SYSTEMS.includes(value as UnitSystem) ? (value as UnitSystem) : 'original';
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

// Storage can be missing or throw (private windows, blocked site data); the choice is only a convenience.
// A missing storage throws in the call and lands in the catch.
export function loadUnitSystem(storage: () => Store | undefined): UnitSystem {
	try {
		return unitSystemFrom(storage()!.getItem(UNIT_STORAGE_KEY));
	} catch {
		return 'original';
	}
}

export function saveUnitSystem(storage: () => Store | undefined, system: UnitSystem): boolean {
	try {
		storage()!.setItem(UNIT_STORAGE_KEY, system);
		return true;
	} catch {
		return false;
	}
}

export function parseServings(text: string | null | undefined): number | null {
	// Number() gives 0 or NaN for null, undefined and the empty string.
	const value = Number(text);
	if (!Number.isFinite(value) || value <= 0 || value > 1000) return null;
	return value;
}

export function shoppingBody(path: string, base: number | null, servings: number | null) {
	return { action: 'add-recipes', recipes: [{ path, quantity: servingsQuantity(servings, base) }] };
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

export async function shareLink(nav: Sharer, title: string, url: string): Promise<'shared' | 'copied' | 'cancelled'> {
	if (nav.share) {
		try {
			await nav.share({ title, url });
			return 'shared';
		} catch (error) {
			if (isAbort(error)) return 'cancelled';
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

// Numbered on from one section to the next.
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
