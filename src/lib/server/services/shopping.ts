import { indexAisle, matchAisle, type AisleIndex, normalizeName, parseAisle } from '../../cooklang/aisle';
import { parseIngredientLine } from '../../cooklang/ingredient-line';
import { parseMenu, type Menu } from '../../cooklang/menu';
import { parsePantry } from '../../cooklang/pantry';
import {
	checkLine,
	compactChecked,
	parseChecked,
	parseShoppingList,
	serializeShoppingList,
	type ShoppingEntry,
	type ShoppingFree
} from '../../cooklang/shopping';
import { buildShoppingList, collectNeeds, type ShoppingGroup, type ShoppingLoader, type ShoppingRow } from '../../cooklang/shopping-list';
import type { Quantity } from '../../cooklang/types';
import type { Author } from '../git';
import { AISLE_FILE, baseName, cleanPath, PANTRY_FILE, SHOPPING_CHECKED, SHOPPING_LIST } from '../paths';
import { StoreError, type DataEdit, type RecipeStore } from '../store';
import { readHouseholdSettings } from './household';
import { itemAt } from './item-at';

export function entryLabel(path: string): string {
	return baseName(path).replace(/\.menu$/v, '');
}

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
	atHome: ShoppingRow[];
	missing: string[];
	warnings: string[];
}

function isMenuPath(path: string): boolean {
	return path.endsWith('.menu');
}

export async function readMenu(store: RecipeStore, path: string): Promise<Menu | null> {
	let file: string;
	try {
		file = cleanPath(path);
	} catch {
		return null;
	}
	return isMenuPath(file) && store.dataExists(file) ? parseMenu(await store.readData(file)) : null;
}

export function shoppingLoader(store: RecipeStore): ShoppingLoader {
	return {
		recipe: (path) => store.parsed(path),
		menu: (path) => readMenu(store, path)
	};
}

async function readList(store: RecipeStore): Promise<ShoppingEntry[]> {
	return parseShoppingList(await store.readData(SHOPPING_LIST));
}

async function listIn(tx: DataEdit): Promise<ShoppingEntry[]> {
	return parseShoppingList(await tx.read(SHOPPING_LIST));
}

async function writeList(tx: DataEdit, entries: ShoppingEntry[], message: string): Promise<void> {
	await tx.write(SHOPPING_LIST, serializeShoppingList(entries), message);
}

export async function shoppingView(store: RecipeStore, today = new Date()): Promise<ShoppingView> {
	const entries = await readList(store);
	const [checkedText, aisleText, pantryText, household] = await Promise.all([
		store.readData(SHOPPING_CHECKED),
		store.readData(AISLE_FILE),
		store.readData(PANTRY_FILE),
		readHouseholdSettings(store)
	]);
	const { needs, missing, warnings } = await collectNeeds(entries, shoppingLoader(store));
	let pantry: ReturnType<typeof parsePantry> = [];
	try {
		pantry = parsePantry(pantryText);
	} catch {
		warnings.push(`${PANTRY_FILE} could not be read, so pantry stock is not shown`);
	}
	if (household.error) warnings.push(household.error);
	const { groups, atHome } = buildShoppingList(needs, indexAisle(parseAisle(aisleText)), pantry, parseChecked(checkedText), {
		pantrySubtraction: household.settings.pantrySubtraction,
		today
	});
	const titles = new Map(store.list().map((s) => [s.path, s.title]));
	const view: ListEntry[] = [];
	for (const [index, entry] of entries.entries()) {
		if (entry.kind === 'item') {
			view.push({ index, kind: 'item', path: null, label: entry.name, quantity: entry.quantity, found: true });
		} else if (isMenuPath(entry.path)) {
			const isFound = (await readMenu(store, entry.path)) !== null;
			view.push({ index, kind: 'menu', path: entry.path, label: entryLabel(entry.path), quantity: entry.quantity, found: isFound });
		} else {
			const title = titles.get(entry.path);
			view.push({
				index,
				kind: 'recipe',
				path: entry.path,
				label: title ?? entryLabel(entry.path),
				quantity: entry.quantity,
				found: title !== undefined
			});
		}
	}
	return { entries: view, groups, atHome, missing, warnings };
}

export async function addReferences(
	store: RecipeStore,
	author: Author,
	refs: { path: string; quantity: Quantity | null }[]
): Promise<void> {
	await store.update(author, async (tx) => {
		const entries = await listIn(tx);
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
			added.push(entryLabel(path));
		}
		if (added.length > 0) await writeList(tx, entries, `Add ${added.join(', ')} to the shopping list`);
	});
}

export async function addItems(store: RecipeStore, author: Author, lines: string[]): Promise<void> {
	await store.update(author, async (tx) => {
		const entries = await listIn(tx);
		const names: string[] = [];
		for (const line of lines) {
			if (!line.trim()) continue;
			const { name, quantity } = parseIngredientLine(line);
			entries.push({ kind: 'item', name, quantity });
			names.push(name);
		}
		if (names.length > 0) await writeList(tx, entries, `Add ${names.join(', ')} to the shopping list`);
	});
}

export async function updateEntry(store: RecipeStore, author: Author, index: number, quantity: Quantity | null): Promise<void> {
	await store.update(author, async (tx) => {
		const entries = await listIn(tx);
		const entry = itemAt(entries, index);
		if (!entry) throw new StoreError('That item is no longer on the list', 404);
		entries[index] = { ...entry, quantity };
		await writeList(tx, entries, 'Update shopping list');
	});
}

export async function removeEntry(store: RecipeStore, author: Author, index: number): Promise<void> {
	await store.update(author, async (tx) => {
		const entries = await listIn(tx);
		const entry = itemAt(entries, index);
		if (!entry) throw new StoreError('That item is no longer on the list', 404);
		entries.splice(index, 1);
		const name = entry.kind === 'item' ? entry.name : entryLabel(entry.path);
		await writeList(tx, entries, `Remove ${name} from the shopping list`);
	});
}

// The names a free item answers to: its own and its aisle common name, so "whole milk" is also "Milk".
function aliases(aisle: AisleIndex, name: string): string[] {
	return [name, matchAisle(aisle, name)?.commonName ?? name].map((alias) => normalizeName(alias));
}

export async function removeItems(store: RecipeStore, author: Author, names: string[]): Promise<void> {
	const wanted = new Set(names.map((name) => normalizeName(name)));
	await store.update(author, async (tx) => {
		const aisle = indexAisle(parseAisle(await tx.read(AISLE_FILE)));
		const entries = await listIn(tx);
		const removed = entries.filter(
			(entry): entry is ShoppingFree => entry.kind === 'item' && aliases(aisle, entry.name).some((n) => wanted.has(n))
		);
		if (removed.length === 0) throw new StoreError('That item is no longer on the list', 404);
		const gone = new Set<ShoppingEntry>(removed);
		const kept = entries.filter((entry) => !gone.has(entry));
		const label = [...new Set(removed.map((entry) => entry.name))].join(', ');
		await writeList(tx, kept, `Remove ${label} from the shopping list`);
	});
}

export async function setChecked(store: RecipeStore, author: Author, names: string[], checked: boolean): Promise<void> {
	const lines = names.filter((n) => n.trim()).map((n) => checkLine(n, checked));
	if (lines.length === 0) return;
	await store.update(author, (tx) => tx.append(SHOPPING_CHECKED, lines.join(''), checked ? 'Check off shopping' : 'Uncheck shopping'));
}

export async function clearList(store: RecipeStore, author: Author): Promise<void> {
	await store.update(
		author,
		async (tx) => {
			await tx.write(SHOPPING_LIST, '', 'Clear the shopping list');
			await tx.write(SHOPPING_CHECKED, '', 'Clear the shopping list');
		},
		'now'
	);
}

function rowKey(aisle: AisleIndex, name: string): string {
	return normalizeName(matchAisle(aisle, name)?.commonName ?? name);
}

// The same rule as buildShoppingList(): a row is checked when its common name or any merged name is.
function checkedRows(needs: { name: string }[], aisle: AisleIndex, state: Map<string, boolean>): Set<string> {
	const rows = new Set<string>();
	for (const need of needs) {
		const key = rowKey(aisle, need.name);
		if ([key, normalizeName(need.name)].some((name) => state.get(name) === true)) rows.add(key);
	}
	return rows;
}

// Also drops check-offs for things no longer on the list, so the log stays short.
export async function removeChecked(store: RecipeStore, author: Author): Promise<void> {
	await store.update(
		author,
		async (tx) => {
			const state = parseChecked(await tx.read(SHOPPING_CHECKED));
			const aisle = indexAisle(parseAisle(await tx.read(AISLE_FILE)));
			const all = await listIn(tx);
			const before = await collectNeeds(all, shoppingLoader(store));
			const checked = checkedRows(before.needs, aisle, state);
			const entries = all.filter((entry) => entry.kind !== 'item' || !checked.has(rowKey(aisle, entry.name)));
			const message = 'Remove checked items from the shopping list';
			await writeList(tx, entries, message);
			const { needs } = await collectNeeds(entries, shoppingLoader(store));
			const names = needs.flatMap((need) => [need.name, rowKey(aisle, need.name)]);
			await tx.write(SHOPPING_CHECKED, compactChecked(state, names), message);
		},
		'now'
	);
}
