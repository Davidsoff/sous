import { indexAisle, matchAisle, normalizeName, parseAisle } from '../../cooklang/aisle';
import { parseIngredientLine } from '../../cooklang/ingredient-line';
import { parseMenu, type Menu } from '../../cooklang/menu';
import { parsePantry } from '../../cooklang/pantry';
import { checkLine, compactChecked, parseChecked, parseShoppingList, serializeShoppingList, type ShoppingEntry, type ShoppingFree } from '../../cooklang/shopping';
import { buildShoppingList, collectNeeds, type ShoppingGroup, type ShoppingLoader } from '../../cooklang/shopping-list';
import type { Quantity } from '../../cooklang/types';
import type { Author } from '../git';
import { cleanPath } from '../paths';
import { AISLE_FILE, PANTRY_FILE, SHOPPING_CHECKED, SHOPPING_LIST, StoreError, type RecipeStore } from '../store';

export interface ListEntry {
	index: number;
	kind: 'recipe' | 'menu' | 'item';
	path: string | null;
	label: string;
	quantity: Quantity | null;
	found: boolean;
}

export interface ShoppingView {
	entries: ListEntry[];
	groups: ShoppingGroup[];
	missing: string[];
	warnings: string[];
}

export function isMenuPath(path: string): boolean {
	return path.endsWith('.menu');
}

export async function readMenu(store: RecipeStore, path: string): Promise<Menu | null> {
	let file: string;
	try {
		file = cleanPath(path);
	} catch {
		return null;
	}
	if (!isMenuPath(file) || !store.dataExists(file)) return null;
	return parseMenu(await store.readData(file));
}

export function shoppingLoader(store: RecipeStore): ShoppingLoader {
	return {
		recipe: (path) => store.parsed(path),
		menu: (path) => readMenu(store, path)
	};
}

export async function readList(store: RecipeStore): Promise<ShoppingEntry[]> {
	return parseShoppingList(await store.readData(SHOPPING_LIST));
}

async function writeList(store: RecipeStore, entries: ShoppingEntry[], author: Author, message: string): Promise<void> {
	await store.writeData(SHOPPING_LIST, serializeShoppingList(entries), author, message);
}

export async function shoppingView(store: RecipeStore): Promise<ShoppingView> {
	const entries = await readList(store);
	const [checkedText, aisleText, pantryText] = await Promise.all([
		store.readData(SHOPPING_CHECKED),
		store.readData(AISLE_FILE),
		store.readData(PANTRY_FILE)
	]);
	const { needs, missing, warnings } = await collectNeeds(entries, shoppingLoader(store));
	let pantry: ReturnType<typeof parsePantry> = [];
	try {
		pantry = parsePantry(pantryText);
	} catch {
		warnings.push(`${PANTRY_FILE} could not be read, so pantry stock is not shown`);
	}
	const groups = buildShoppingList(needs, indexAisle(parseAisle(aisleText)), pantry, parseChecked(checkedText));
	const titles = new Map(store.list().map((s) => [s.path, s.title]));
	const view: ListEntry[] = [];
	for (const [index, entry] of entries.entries()) {
		if (entry.kind === 'item') {
			view.push({ index, kind: 'item', path: null, label: entry.name, quantity: entry.quantity, found: true });
		} else if (isMenuPath(entry.path)) {
			const found = (await readMenu(store, entry.path)) !== null;
			view.push({ index, kind: 'menu', path: entry.path, label: entry.path.replace(/\.menu$/, '').split('/').pop()!, quantity: entry.quantity, found });
		} else {
			const title = titles.get(entry.path);
			view.push({ index, kind: 'recipe', path: entry.path, label: title ?? entry.path.split('/').pop()!, quantity: entry.quantity, found: title !== undefined });
		}
	}
	return { entries: view, groups, missing, warnings };
}

export async function addReferences(store: RecipeStore, author: Author, refs: Array<{ path: string; quantity: Quantity | null }>): Promise<void> {
	const entries = await readList(store);
	const added: string[] = [];
	for (const ref of refs) {
		const path = cleanPath(ref.path);
		if (isMenuPath(path)) {
			if ((await readMenu(store, path)) === null) throw new StoreError(`${path} does not exist`, 404);
			if (entries.some((e) => e.kind === 'ref' && e.path === path)) continue;
		} else if (!store.exists(path)) {
			throw new StoreError(`${path} does not exist`, 404);
		}
		entries.push({ kind: 'ref', path, quantity: ref.quantity, optional: false, selections: [], children: [] });
		added.push(path.split('/').pop()!.replace(/\.menu$/, ''));
	}
	if (added.length) await writeList(store, entries, author, `Add ${added.join(', ')} to the shopping list`);
}

export async function addItems(store: RecipeStore, author: Author, lines: string[]): Promise<void> {
	const entries = await readList(store);
	const names: string[] = [];
	for (const line of lines) {
		if (!line.trim()) continue;
		const { name, quantity } = parseIngredientLine(line);
		entries.push({ kind: 'item', name, quantity });
		names.push(name);
	}
	if (names.length) await writeList(store, entries, author, `Add ${names.join(', ')} to the shopping list`);
}

export async function updateEntry(store: RecipeStore, author: Author, index: number, quantity: Quantity | null): Promise<void> {
	const entries = await readList(store);
	const entry = entries[index];
	if (!entry) throw new StoreError('That item is no longer on the list', 404);
	entries[index] = { ...entry, quantity };
	await writeList(store, entries, author, 'Update shopping list');
}

export async function removeEntry(store: RecipeStore, author: Author, index: number): Promise<void> {
	const entries = await readList(store);
	const [entry] = entries.splice(index, 1);
	if (!entry) throw new StoreError('That item is no longer on the list', 404);
	const name = entry.kind === 'item' ? entry.name : entry.path.split('/').pop()!.replace(/\.menu$/, '');
	await writeList(store, entries, author, `Remove ${name} from the shopping list`);
}

// Matches by aisle common name too, so "whole milk" goes when the row is "Milk".
export async function removeItems(store: RecipeStore, author: Author, names: string[]): Promise<void> {
	const wanted = new Set(names.map(normalizeName));
	const aisle = indexAisle(parseAisle(await store.readData(AISLE_FILE)));
	const entries = await readList(store);
	const matches = (name: string) => [name, matchAisle(aisle, name)?.commonName ?? name].some((n) => wanted.has(normalizeName(n)));
	const removed = entries.filter((entry): entry is ShoppingFree => entry.kind === 'item' && matches(entry.name));
	if (!removed.length) throw new StoreError('That item is no longer on the list', 404);
	const gone = new Set<ShoppingEntry>(removed);
	const kept = entries.filter((entry) => !gone.has(entry));
	const label = [...new Set(removed.map((entry) => entry.name))].join(', ');
	await writeList(store, kept, author, `Remove ${label} from the shopping list`);
}

export async function setChecked(store: RecipeStore, author: Author, names: string[], checked: boolean): Promise<void> {
	const lines = names.filter((n) => n.trim()).map((n) => checkLine(n, checked));
	if (!lines.length) return;
	await store.appendData(SHOPPING_CHECKED, lines.join(''), author, checked ? 'Check off shopping' : 'Uncheck shopping');
}

export async function clearList(store: RecipeStore, author: Author): Promise<void> {
	await store.writeData(SHOPPING_LIST, '', author, 'Clear the shopping list');
	await store.writeData(SHOPPING_CHECKED, '', author, 'Clear the shopping list', 'now');
}

// Also drops check-offs for things no longer on the list, so the log stays short.
export async function removeChecked(store: RecipeStore, author: Author): Promise<void> {
	const state = parseChecked(await store.readData(SHOPPING_CHECKED));
	const entries = (await readList(store)).filter((entry) => entry.kind !== 'item' || state.get(normalizeName(entry.name)) !== true);
	const message = 'Remove checked items from the shopping list';
	await store.writeData(SHOPPING_LIST, serializeShoppingList(entries), author, message);
	const { needs } = await collectNeeds(entries, shoppingLoader(store));
	const aisle = indexAisle(parseAisle(await store.readData(AISLE_FILE)));
	const names = needs.flatMap((need) => [need.name, matchAisle(aisle, need.name)?.commonName ?? need.name]);
	await store.writeData(SHOPPING_CHECKED, compactChecked(state, names), author, message, 'now');
}
