import { assignAisle, normalizeName, parseAisle, serializeAisle, type AisleCategory } from '../../cooklang/aisle';
import { defined } from '../../cooklang/defined';
import { parsePantry, serializePantry, type PantryItem } from '../../cooklang/pantry';
import { errorMessage } from '../errors';
import type { Author } from '../git';
import { InputError } from '../input';
import { AISLE_FILE, PANTRY_FILE } from '../paths';
import { StoreError, type DataEdit, type RecipeStore } from '../store';

function pantryFrom(text: string): { items: PantryItem[]; error: string | null } {
	try {
		return { items: parsePantry(text), error: null };
	} catch (error) {
		return {
			items: [],
			error: `${PANTRY_FILE} is not valid TOML: ${defined(errorMessage(error).split('\n', 1)[0])}`
		};
	}
}

export async function readPantry(store: RecipeStore): Promise<{ items: PantryItem[]; error: string | null }> {
	return pantryFrom(await store.readData(PANTRY_FILE));
}

// Reads, changes and writes the pantry as one locked update. A broken file is never overwritten.
async function changePantry(
	store: RecipeStore,
	author: Author,
	change: (items: PantryItem[]) => { items: PantryItem[]; message: string }
): Promise<void> {
	await store.update(author, async (tx) => {
		const { items, error } = pantryFrom(await tx.read(PANTRY_FILE));
		if (error) throw new StoreError(`${error}. Fix the file in git first.`, 409);
		const changed = change(items);
		await tx.write(PANTRY_FILE, serializePantry(changed.items), changed.message);
	});
}

function isSameItem(a: { name: string; section: string }, b: { name: string; section: string }): boolean {
	return normalizeName(a.name) === normalizeName(b.name) && a.section.trim() === b.section.trim();
}

// `original` names the item being edited when it is renamed or moved.
export async function savePantryItem(
	store: RecipeStore,
	author: Author,
	item: PantryItem,
	original: { name: string; section: string } | null
): Promise<void> {
	const name = item.name.trim();
	if (!name) throw new InputError('Name the item');
	const section = item.section.trim();
	if (!section) throw new InputError('Pick a section for the item');
	const clean = { ...item, name, section };
	await changePantry(store, author, (items) => {
		const index = original ? items.findIndex((index_) => isSameItem(index_, original)) : -1;
		if (original && index === -1) throw new StoreError(`${original.name} is no longer in the pantry`, 404);
		if (items.some((index_, n) => n !== index && isSameItem(index_, clean))) throw new StoreError(`${name} is already in ${section}`, 409);
		if (index === -1) items.push(clean);
		else items[index] = clean;
		return { items, message: `${index === -1 ? 'Add' : 'Update'} ${name} in the pantry` };
	});
}

export async function deletePantryItem(store: RecipeStore, author: Author, key: { name: string; section: string }): Promise<void> {
	await changePantry(store, author, (items) => {
		const remaining = items.filter((index) => !isSameItem(index, key));
		if (remaining.length === items.length) throw new StoreError(`${key.name} is not in the pantry`, 404);
		return { items: remaining, message: `Remove ${key.name.trim()} from the pantry` };
	});
}

export async function readAisles(store: RecipeStore): Promise<{ categories: AisleCategory[]; text: string }> {
	const text = await store.readData(AISLE_FILE);
	return { categories: parseAisle(text), text };
}

export async function saveAisleText(store: RecipeStore, author: Author, text: string): Promise<AisleCategory[]> {
	const categories = parseAisle(text);
	const normalised = !text || text.endsWith('\n') ? text : `${text}\n`;
	await store.update(author, (tx) => tx.write(AISLE_FILE, normalised, 'Update aisles'), 'now');
	return categories;
}

// Puts the ingredient and its synonyms in the aisle. It runs inside the store update of the caller.
export async function putInAisle(tx: DataEdit, ingredient: string, category: string): Promise<void> {
	const name = ingredient.trim();
	if (!name) throw new InputError('Name the ingredient');
	const aisle = category.trim();
	if (!aisle || /[\n\[\]]/v.test(aisle)) throw new InputError('Pick an aisle');
	const updated = assignAisle(parseAisle(await tx.read(AISLE_FILE)), name, aisle);
	await tx.write(AISLE_FILE, serializeAisle(updated), `Put ${name} in ${aisle}`);
}

export async function setAisle(store: RecipeStore, author: Author, ingredient: string, category: string): Promise<void> {
	await store.update(author, (tx) => putInAisle(tx, ingredient, category));
}
