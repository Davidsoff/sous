import { assignAisle, parseAisle, serializeAisle, type AisleCategory } from '../../cooklang/aisle';
import { pantryItemId, parsePantry, serializePantry, type PantryItem } from '../../cooklang/pantry';
import { errorMessage, firstLine } from '../errors';
import type { Author } from '../git';
import { InputError } from '../input';
import { AISLE_FILE, PANTRY_FILE } from '../paths';
import { StoreError, type DataEdit, type RecipeStore } from '../store';

interface PantryContent {
	items: PantryItem[];
	error: string | null;
}

interface AisleContent {
	categories: AisleCategory[];
	text: string;
	error: string | null;
}

export interface PantryView {
	pantry: PantryContent;
	aisles: AisleContent;
}

type Files = Pick<DataEdit, 'read'>;

// A file that Sous cannot read gives no items and the reason, so that a page can show the rest of its data.
export async function pantryFrom({ read }: Files): Promise<PantryContent> {
	let text: string;
	try {
		text = await read(PANTRY_FILE);
	} catch (error) {
		return { items: [], error: errorMessage(error) };
	}
	try {
		return { items: parsePantry(text), error: null };
	} catch (error) {
		return {
			items: [],
			error: `${PANTRY_FILE} is not valid TOML: ${firstLine(error)}`
		};
	}
}

export async function aislesFrom({ read }: Files): Promise<AisleContent> {
	try {
		const text = await read(AISLE_FILE);
		return { categories: parseAisle(text), text, error: null };
	} catch (error) {
		return { categories: [], text: '', error: errorMessage(error) };
	}
}

function filesOf(store: RecipeStore): Files {
	return { read: (file) => store.readData(file) };
}

export async function readPantry(store: RecipeStore): Promise<PantryContent> {
	return pantryFrom(filesOf(store));
}

async function viewFrom(files: Files): Promise<PantryView> {
	const [pantry, aisles] = await Promise.all([pantryFrom(files), aislesFrom(files)]);
	return { pantry, aisles };
}

export function pantryView(store: RecipeStore): Promise<PantryView> {
	return viewFrom(filesOf(store));
}

// Reads the view in the same locked update as the change, so a change that runs later is not in it.
function updateAndView(store: RecipeStore, author: Author, edit: (tx: DataEdit) => Promise<void>, mode?: 'now'): Promise<PantryView> {
	return store.update(
		author,
		async (tx) => {
			await edit(tx);
			return viewFrom(tx);
		},
		mode
	);
}

// Reads, changes and writes the pantry as one locked update. A broken file is never overwritten.
async function changePantry(
	store: RecipeStore,
	author: Author,
	edit: (items: PantryItem[]) => { items: PantryItem[]; message: string }
): Promise<PantryView> {
	return updateAndView(store, author, async (tx) => {
		const { items, error } = await pantryFrom(tx);
		if (error) throw new StoreError(`${error}. Fix the file in git first.`, 409);
		const changed = edit(items);
		await tx.write(PANTRY_FILE, serializePantry(changed.items), changed.message);
	});
}

function isSameItem(a: { name: string; section: string }, b: { name: string; section: string }): boolean {
	return pantryItemId(a) === pantryItemId(b);
}

// `original` names the item being edited when it is renamed or moved.
export async function savePantryItem(
	store: RecipeStore,
	author: Author,
	item: PantryItem,
	original: { name: string; section: string } | null
): Promise<PantryView> {
	const name = item.name.trim();
	if (!name) throw new InputError('Name the item');
	const section = item.section.trim();
	if (!section) throw new InputError('Pick a storage place for the item');
	const clean = { ...item, name, section };
	return changePantry(store, author, (items) => {
		const index = original ? items.findIndex((index_) => isSameItem(index_, original)) : -1;
		if (original && index === -1) throw new StoreError(`${original.name} is no longer in the pantry`, 404);
		if (items.some((index_, n) => n !== index && isSameItem(index_, clean))) throw new StoreError(`${name} is already in ${section}`, 409);
		if (index === -1) items.push(clean);
		else items[index] = clean;
		return { items, message: `${index === -1 ? 'Add' : 'Update'} ${name} in the pantry` };
	});
}

export async function deletePantryItem(store: RecipeStore, author: Author, key: { name: string; section: string }): Promise<PantryView> {
	return changePantry(store, author, (items) => {
		const remaining = items.filter((index) => !isSameItem(index, key));
		if (remaining.length === items.length) throw new StoreError(`${key.name} is not in the pantry`, 404);
		return { items: remaining, message: `Remove ${key.name.trim()} from the pantry` };
	});
}

export async function readAisles(store: RecipeStore): Promise<AisleContent> {
	return aislesFrom(filesOf(store));
}

export async function saveAisleText(store: RecipeStore, author: Author, text: string): Promise<PantryView> {
	const normalised = !text || text.endsWith('\n') ? text : `${text}\n`;
	return updateAndView(store, author, (tx) => tx.write(AISLE_FILE, normalised, 'Update aisles'), 'now');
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

export async function setAisle(store: RecipeStore, author: Author, ingredient: string, category: string): Promise<PantryView> {
	return updateAndView(store, author, (tx) => putInAisle(tx, ingredient, category));
}
