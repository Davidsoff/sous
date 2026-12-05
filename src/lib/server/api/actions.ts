import { parseRecipe } from '../cooklang/parse';
import type { Author } from '../git';
import { asObject, flag, integer, InputError, oneOf, optionalText, quantity, text, textList, type Body } from '../input';
import { fileNameFor, recipePath } from '../paths';
import type { RecipeStore } from '../store';
import { addToPlan, moveInPlan, removeFromPlan, setDinnerServings } from '../services/plan';
import { deletePantryItem, saveAisleText, savePantryItem, setAisle } from '../services/pantry';
import { addItems, addReferences, clearList, removeChecked, removeEntry, removeItems, setChecked, updateEntry } from '../services/shopping';
import { MAX_SERVINGS } from '../../cooklang/dinner';
import type { PantryItem } from '../../cooklang/pantry';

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

export async function planAction(store: RecipeStore, author: Author, plansDir: string, body: Body): Promise<void> {
	switch (oneOf(body, 'action', PLAN_ACTIONS)) {
		case 'add': {
			const date = text(body, 'date', { max: 10 });
			const label = optionalText(body, 'label', { max: 100 });
			const path = optionalText(body, 'path', { max: 1000 });
			const amount = quantity(body, 'quantity');
			const entry = path
				? { kind: 'recipe' as const, path, quantity: amount }
				: { kind: 'ingredient' as const, name: text(body, 'name', { max: 200 }).replace(/[@{}\n,]/g, ' ').trim(), quantity: amount };
			return addToPlan(store, author, plansDir, date, label, entry);
		}
		case 'remove':
			await removeFromPlan(store, author, plansDir, text(body, 'date', { max: 10 }), integer(body, 'meal'), integer(body, 'entry'));
			return;
		case 'move':
			return moveInPlan(
				store,
				author,
				plansDir,
				{ date: text(body, 'date', { max: 10 }), meal: integer(body, 'meal'), entry: integer(body, 'entry') },
				{ date: text(body, 'toDate', { max: 10 }), label: optionalText(body, 'toLabel', { max: 100 }) }
			);
		case 'set-dinner-servings':
			return setDinnerServings(store, author, plansDir, text(body, 'week', { max: 8 }), optionalText(body, 'date', { max: 10 }), optionalServings(body));
	}
}

const PANTRY_ACTIONS = ['save', 'delete', 'aisles', 'set-aisle'] as const;

function pantryItem(body: Body): PantryItem {
	const date = (key: string) => {
		const value = optionalText(body, key, { max: 20 });
		if (value !== null && !/^(\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4})$/.test(value.trim())) throw new InputError(`"${key}" must be a date`);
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
