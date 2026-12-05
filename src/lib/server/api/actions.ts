import { parseRecipe } from '../cooklang/parse';
import type { Author } from '../git';
import { asObject, flag, integer, InputError, oneOf, optionalText, quantity, text, textList, type Body } from '../input';
import { fileNameFor, recipePath } from '../paths';
import type { RecipeStore } from '../store';
import { addToPlan, moveInPlan, removeFromPlan, setDinnerServings } from '../services/plan';
import { deletePantryItem, saveAisleText, savePantryItem, setAisle } from '../services/pantry';
import { addItems, addReferences, clearList, removeChecked, removeEntry, removeItems, setChecked, updateEntry } from '../services/shopping';
import { isCalendarDate, isIsoWeek } from '../../cooklang/calendar';
import { MAX_SERVINGS } from '../../cooklang/dinner';
import { mealLabelProblem } from '../../cooklang/menu';
import { parsePantryDate, type PantryItem } from '../../cooklang/pantry';

const MAX_RECIPE = 500_000;

export function freePath(store: RecipeStore, folder: string | null, title: string): string {
	const base = fileNameFor(title);
	const prefix = folder?.trim() ? `${recipePath(folder)}/` : '';
	for (let n = 1; ; n++) {
		const path = recipePath(`${prefix}${n === 1 ? base : `${base} ${n}`}`);
		if (!store.exists(path)) return path;
	}
}

export async function createRecipe(store: RecipeStore, author: Author, body: Body) {
	const content = text(body, 'text', { max: MAX_RECIPE });
	const explicit = optionalText(body, 'path', { max: 1000 });
	const title = optionalText(body, 'title', { max: 300 }) ?? parseRecipe(content).meta.title ?? 'Untitled recipe';
	const path = explicit ? recipePath(explicit) : freePath(store, optionalText(body, 'folder', { max: 800 }), title);
	return store.save(path, content, author, { message: optionalText(body, 'message', { max: 500 }) ?? undefined });
}

export async function updateRecipe(store: RecipeStore, author: Author, path: string, body: Body) {
	const content = text(body, 'text', { max: MAX_RECIPE });
	const target = optionalText(body, 'path', { max: 1000 }) ?? path;
	return store.save(target, content, author, { previousPath: path, message: optionalText(body, 'message', { max: 500 }) ?? undefined });
}

const SHOPPING_ACTIONS = ['add-recipes', 'add-items', 'update', 'remove', 'remove-items', 'check', 'clear', 'remove-checked'] as const;

export async function shoppingAction(store: RecipeStore, author: Author, body: Body): Promise<void> {
	switch (oneOf(body, 'action', SHOPPING_ACTIONS)) {
		case 'add-recipes': {
			const list = body.recipes;
			if (!Array.isArray(list) || list.length === 0 || list.length > 100) throw new InputError('"recipes" must list 1 to 100 recipes');
			const refs = list.map((item) => {
				const ref = asObject(item, 'Each recipe');
				return { path: text(ref, 'path', { max: 1000 }), quantity: quantity(ref, 'quantity') };
			});
			return addReferences(store, author, refs);
		}
		case 'add-items':
			return addItems(store, author, textList(body, 'items', 200).map((item) => item.slice(0, 300)));
		case 'update':
			return updateEntry(store, author, integer(body, 'index'), quantity(body, 'quantity'));
		case 'remove':
			return removeEntry(store, author, integer(body, 'index'));
		case 'remove-items':
			return removeItems(store, author, textList(body, 'names', 500));
		case 'check':
			return setChecked(store, author, textList(body, 'names', 500), flag(body, 'checked'));
		case 'clear':
			return clearList(store, author);
		case 'remove-checked':
			return removeChecked(store, author);
	}
}

const PLAN_ACTIONS = ['add', 'remove', 'move', 'set-dinner-servings'] as const;

function optionalServings(body: Body): number | null {
	if (body.servings === undefined || body.servings === null) return null;
	const servings = integer(body, 'servings', 1);
	if (servings > MAX_SERVINGS) throw new InputError(`"servings" must be ${MAX_SERVINGS} or less`);
	return servings;
}

function planDate(value: string, key: string): string {
	if (!isCalendarDate(value)) throw new InputError(`"${key}" must be a real date like 2026-12-04`);
	return value;
}

function planWeek(body: Body): string {
	const week = text(body, 'week', { max: 8 });
	if (!isIsoWeek(week)) throw new InputError(`"week" must be a week that exists, like 2026-W49`);
	return week;
}

function mealLabel(body: Body, key: string): string | null {
	const label = optionalText(body, key, { max: 1000 })?.trim() || null;
	const problem = mealLabelProblem(label);
	if (problem) throw new InputError(`"${key}": ${problem}`);
	return label;
}

export async function planAction(store: RecipeStore, author: Author, plansDir: string, body: Body): Promise<void> {
	switch (oneOf(body, 'action', PLAN_ACTIONS)) {
		case 'add': {
			const date = planDate(text(body, 'date', { max: 10 }), 'date');
			const label = mealLabel(body, 'label');
			const path = optionalText(body, 'path', { max: 1000 });
			const amount = quantity(body, 'quantity');
			const entry = path
				? { kind: 'recipe' as const, path, quantity: amount }
				: { kind: 'ingredient' as const, name: text(body, 'name', { max: 200 }).replace(/[@{}\n,]/g, ' ').trim(), quantity: amount };
			return addToPlan(store, author, plansDir, date, label, entry);
		}
		case 'remove':
			await removeFromPlan(store, author, plansDir, planDate(text(body, 'date', { max: 10 }), 'date'), integer(body, 'meal'), integer(body, 'entry'));
			return;
		case 'move': {
			const from = { date: planDate(text(body, 'date', { max: 10 }), 'date'), meal: integer(body, 'meal'), entry: integer(body, 'entry') };
			const to = { date: planDate(text(body, 'toDate', { max: 10 }), 'toDate'), label: mealLabel(body, 'toLabel') };
			return moveInPlan(store, author, plansDir, from, to);
		}
		case 'set-dinner-servings': {
			const week = planWeek(body);
			const date = optionalText(body, 'date', { max: 10 });
			return setDinnerServings(store, author, plansDir, week, date === null ? null : planDate(date, 'date'), optionalServings(body));
		}
	}
}

const PANTRY_ACTIONS = ['save', 'delete', 'aisles', 'set-aisle'] as const;

function pantryItem(body: Body): PantryItem {
	const date = (key: string) => {
		const value = optionalText(body, key, { max: 20 });
		const valid = value === null || (/^(\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4})$/.test(value.trim()) && parsePantryDate(value) !== null);
		if (!valid) throw new InputError(`"${key}" must be a real date like 2026-12-04 or 04.12.2026`);
		return value?.trim() ?? null;
	};
	return {
		name: text(body, 'name', { max: 200 }),
		section: text(body, 'section', { max: 100 }),
		quantity: quantity(body, 'quantity'),
		low: quantity(body, 'low'),
		expire: date('expire'),
		bought: date('bought')
	};
}

function original(body: Body): { name: string; section: string } | null {
	if (body.original === undefined || body.original === null) return null;
	const value = asObject(body.original, '"original"');
	return { name: text(value, 'name', { max: 200 }), section: text(value, 'section', { max: 100 }) };
}

export async function pantryAction(store: RecipeStore, author: Author, body: Body): Promise<void> {
	switch (oneOf(body, 'action', PANTRY_ACTIONS)) {
		case 'save':
			return savePantryItem(store, author, pantryItem(body.item === undefined ? {} : asObject(body.item, '"item"')), original(body));
		case 'delete':
			return deletePantryItem(store, author, { name: text(body, 'name', { max: 200 }), section: text(body, 'section', { max: 100 }) });
		case 'aisles':
			await saveAisleText(store, author, text(body, 'text', { max: 200_000, allowEmpty: true }));
			return;
		case 'set-aisle':
			return setAisle(store, author, text(body, 'ingredient', { max: 200 }), text(body, 'aisle', { max: 100 }));
	}
}
