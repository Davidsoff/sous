import { indexAisle, normalizeName, parseAisle, type AisleIndex } from '../../cooklang/aisle';
import { addDays, isoWeek, toIsoDate, weekDates } from '../../cooklang/calendar';
import { defined } from '../../cooklang/defined';
import { parseIngredientLine } from '../../cooklang/ingredient-line';
import { menuRecipes } from '../../cooklang/menu';
import { addedLine, arrivedLine, basketCover, compactInBasket, inBasketUnder, parseInBasket, putBackLine } from '../../cooklang/in-basket';
import {
	checkLine,
	compactChecked,
	parseChecked,
	parseShoppingList,
	serializeShoppingList,
	type ShoppingEntry,
	type ShoppingFree
} from '../../cooklang/shopping';
import { addQuantities, parseQuantity } from '../../cooklang/quantity';
import { referenceAmount, type RecipeSize } from '../../cooklang/reference-amount';
import type { ListedAmount, ListEntry, QuantityChange, ShoppingItem, ShoppingView } from '../../cooklang/shopping-view';
import type { FilledItem } from '../../cooklang/supermarket';
import type { Quantity } from '../../cooklang/types';
import type { Author } from '../git';
import {
	AISLE_FILE,
	baseName,
	cleanPath,
	isWeekMenuFile,
	PANTRY_FILE,
	SHOPPING_CHECKED,
	SHOPPING_IN_BASKET,
	SHOPPING_LIST
} from '../paths';
import { householdSettingsFrom } from '../services/household';
import { aislesFrom, pantryFrom, putInAisle } from '../services/pantry';
import { entryReferences } from '../services/entry-ref';
import { readMenu, readMenuOfWeek } from '../services/week-menu';
import { StoreError, type DataEdit, type RecipeStore } from '../store';
import { buildShoppingList } from './build';
import { isChecked, mergeNeeds, type MergedItem } from './items';
import { collectNeeds, type ShoppingLoader } from './needs';

// The data files as one reader sees them: the store outside the lock, or a transaction inside it.
type Files = Pick<DataEdit, 'read'>;

function entryLabel(path: string): string {
	return baseName(path).replace(/\.menu$/v, '');
}

// The last date in this week and the next week on which each recipe is planned.
// "This week" comes from `today`, the UTC date of the server, as in pantry subtraction. The browser compares the dates with its own date.
// A week menu that Sous cannot read gives no dates. The plan page and the header show that problem.
async function lastPlannedDates(store: RecipeStore, today: Date): Promise<Map<string, string>> {
	const date = toIsoDate(today);
	const planned = new Map<string, string>();
	for (const week of [isoWeek(date), isoWeek(addDays(date, 7))]) {
		const read = await readMenuOfWeek(store, week);
		if (!read) continue;
		// The dates go up, so a later date replaces an earlier one.
		for (const each of weekDates(week)) {
			const recipes = menuRecipes({ ...read.menu, days: read.menu.days.filter((day) => day.date === each) });
			for (const { path } of recipes) planned.set(path, each);
		}
	}
	return planned;
}

function loader(store: RecipeStore): ShoppingLoader {
	return {
		recipe: (path) => store.parsed(path),
		menu: (path) => readMenu(store, path)
	};
}

async function readList(files: Files): Promise<ShoppingEntry[]> {
	return parseShoppingList(await files.read(SHOPPING_LIST));
}

function notOnList(): StoreError {
	return new StoreError('That item is no longer on the list', 404);
}

// Also covers the recipes and choices inside an entry, which the view does not show.
function listReferences(entries: ShoppingEntry[]): string[] {
	return entryReferences(entries.map((entry) => serializeShoppingList([entry])));
}

function entryAt(entries: ShoppingEntry[], ref: string): { index: number; entry: ShoppingEntry } {
	const index = listReferences(entries).indexOf(ref);
	const entry = entries[index];
	if (!entry) throw notOnList();
	return { index, entry };
}

async function writeList(tx: DataEdit, entries: ShoppingEntry[], message: string): Promise<void> {
	await tx.write(SHOPPING_LIST, serializeShoppingList(entries), message);
}

function listedAmount(quantity: Quantity | null, recipe: RecipeSize): ListedAmount {
	const { factor, servings, text } = referenceAmount(quantity, recipe);
	return recipe.servings === null ? { countOf: 'times', count: factor, text } : { countOf: 'servings', count: servings, text };
}

async function listEntries(store: RecipeStore, entries: ShoppingEntry[]): Promise<ListEntry[]> {
	const recipes = new Map(store.list().map((s) => [s.path, s]));
	const refs = listReferences(entries);
	const view: ListEntry[] = [];
	for (const [index, entry] of entries.entries()) {
		const ref = defined(refs[index]);
		if (entry.kind === 'item') {
			view.push({ ref, kind: 'item', path: null, label: entry.name, quantity: entry.quantity, amount: null, found: true, readable: true });
		} else if (isWeekMenuFile(entry.path)) {
			const read = await readMenu(store, entry.path);
			view.push({
				ref,
				kind: 'menu',
				path: entry.path,
				label: entryLabel(entry.path),
				quantity: entry.quantity,
				amount: null,
				found: read !== null,
				readable: !read?.fileProblem
			});
		} else {
			const recipe = recipes.get(entry.path);
			view.push({
				ref,
				kind: 'recipe',
				path: entry.path,
				label: recipe?.title ?? entryLabel(entry.path),
				quantity: entry.quantity,
				amount: recipe ? listedAmount(entry.quantity, recipe) : null,
				found: recipe !== undefined,
				readable: true
			});
		}
	}
	return view;
}

// A file that only adds detail does not stop the shopping list. An edit of the file still gives the error.
async function readDetail(files: Files, file: string, effect: string, warnings: string[]): Promise<string> {
	try {
		return await files.read(file);
	} catch {
		warnings.push(`${file} could not be read, so ${effect}`);
		return '';
	}
}

async function buildView(store: RecipeStore, files: Files, today: Date): Promise<ShoppingView> {
	const entries = await readList(files);
	const unread: string[] = [];
	const checkedText = await readDetail(files, SHOPPING_CHECKED, 'no item shows as checked off', unread);
	const inBasketText = await readDetail(files, SHOPPING_IN_BASKET, 'no item shows as in basket', unread);
	const [aisleList, pantry, household] = await Promise.all([aislesFrom(files), pantryFrom(files), householdSettingsFrom(files)]);
	if (aisleList.error !== null) unread.push(`${AISLE_FILE} could not be read, so the items are not in their aisles`);
	if (pantry.error !== null) unread.push(`${PANTRY_FILE} could not be read, so pantry stock is not shown`);
	if (household.error !== null) unread.push(household.error);
	const planned = await lastPlannedDates(store, today);
	const { needs, missing, warnings } = await collectNeeds(entries, loader(store), planned);
	const { aisles, atHome, inBasket } = buildShoppingList(needs, indexAisle(aisleList.categories), {
		pantry: pantry.items,
		checked: parseChecked(checkedText),
		inBasket: parseInBasket(inBasketText),
		subtraction: { pantrySubtraction: household.settings.pantrySubtraction, today }
	});
	return { entries: await listEntries(store, entries), aisles, atHome, inBasket, missing, warnings: [...warnings, ...unread] };
}

// Builds the view in the same transaction as the change, so a change that runs later is not in it.
async function change(
	store: RecipeStore,
	author: Author,
	edit: (tx: DataEdit) => Promise<void>,
	mode?: 'now' | 'later'
): Promise<ShoppingView> {
	return store.update(
		author,
		async (tx) => {
			await edit(tx);
			return buildView(store, tx, new Date());
		},
		mode
	);
}

export async function shoppingView(store: RecipeStore, today = new Date()): Promise<ShoppingView> {
	return buildView(store, { read: (file) => store.readData(file) }, today);
}

export async function addRecipes(
	store: RecipeStore,
	author: Author,
	refs: { path: string; quantity: Quantity | null }[]
): Promise<ShoppingView> {
	return change(store, author, async (tx) => {
		const entries = await readList(tx);
		const added: string[] = [];
		for (const ref of refs) {
			const path = cleanPath(ref.path);
			if (isWeekMenuFile(path)) {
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

export async function addLooseItems(store: RecipeStore, author: Author, lines: string[]): Promise<ShoppingView> {
	return change(store, author, async (tx) => {
		const entries = await readList(tx);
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

export async function setQuantity(store: RecipeStore, author: Author, ref: string, quantity: Quantity | null): Promise<QuantityChange> {
	let updatedReference = '';
	const view = await change(store, author, async (tx) => {
		const entries = await readList(tx);
		const { index, entry } = entryAt(entries, ref);
		entries[index] = { ...entry, quantity };
		updatedReference = defined(listReferences(entries)[index]);
		await writeList(tx, entries, 'Update shopping list');
	});
	return { ...view, updatedRef: updatedReference };
}

export async function removeEntry(store: RecipeStore, author: Author, ref: string): Promise<ShoppingView> {
	return change(store, author, async (tx) => {
		const entries = await readList(tx);
		const { index, entry } = entryAt(entries, ref);
		entries.splice(index, 1);
		const name = entry.kind === 'item' ? entry.name : entryLabel(entry.path);
		await writeList(tx, entries, `Remove ${name} from the shopping list`);
	});
}

async function mergedItems(store: RecipeStore, entries: ShoppingEntry[], aisle: AisleIndex): Promise<MergedItem[]> {
	// The dates do not change which needs one shopping item merges.
	const { needs } = await collectNeeds(entries, loader(store), new Map());
	return mergeNeeds(needs, aisle);
}

// Finds the shopping item in the list as the transaction sees it.
async function itemByKey(store: RecipeStore, tx: DataEdit, key: string): Promise<{ item: MergedItem; entries: ShoppingEntry[] }> {
	// As in the view, so that a user can check off an item also when Sous cannot read the aisles.
	const { categories } = await aislesFrom(tx);
	const aisle = indexAisle(categories);
	const entries = await readList(tx);
	const items = await mergedItems(store, entries, aisle);
	const item = items.find((each) => each.key === key);
	if (!item) throw notOnList();
	return { item, entries };
}

// Removes only the loose items: the recipe part of the shopping item stays.
export async function removeLooseItem(store: RecipeStore, author: Author, key: string): Promise<ShoppingView> {
	return change(store, author, async (tx) => {
		const { item, entries } = await itemByKey(store, tx, key);
		const removed = entries.filter(
			(entry): entry is ShoppingFree => entry.kind === 'item' && item.names.includes(normalizeName(entry.name))
		);
		if (removed.length === 0) throw new StoreError(`Nothing added by hand is left for ${item.name}`, 409);
		const gone = new Set<ShoppingEntry>(removed);
		const kept = entries.filter((entry) => !gone.has(entry));
		const label = [...new Set(removed.map((entry) => entry.name))].join(', ');
		await writeList(tx, kept, `Remove ${label} from the shopping list`);
	});
}

// The shopping items that are left to buy. The shopping view already keeps the items at home and in basket apart.
export function itemsToBuy(view: ShoppingView): ShoppingItem[] {
	return view.aisles.flatMap((aisle) => aisle.items).filter((item) => !item.checked);
}

// The amounts of a fill that are still left to buy. Null for an item without an amount.
function amountsToMark(left: Quantity[], { quantities, optionalQuantities }: FilledItem): (Quantity | null)[] {
	const filled = [...quantities, ...optionalQuantities];
	return left.length === 0 || filled.length === 0 ? [null] : basketCover(filled.map((text) => parseQuantity(text)))(left).covered;
}

// `filled` has the items of a fill with the amounts that the user saw. Sous marks at most what is still left to buy.
export async function markInBasket(store: RecipeStore, author: Author, supermarket: string, filled: FilledItem[]): Promise<ShoppingView> {
	return change(store, author, async (tx) => {
		const view = await buildView(store, tx, new Date());
		const filledByKey = new Map(filled.map((each) => [each.key, each]));
		const lines = itemsToBuy(view).flatMap((item) => {
			const needed = filledByKey.get(item.key);
			if (!needed) return [];
			const left = addQuantities([...item.quantities, ...item.optionalQuantities]);
			return amountsToMark(left, needed).map((quantity) => addedLine(supermarket, item.name, quantity));
		});
		if (lines.length > 0) await tx.append(SHOPPING_IN_BASKET, lines.join(''), 'Mark items as in basket');
	});
}

// The products of these items are in the basket for sure, so the log gets the amounts that the user saw, also if the need changed
// in the meantime. An item that is checked off or no longer on the list stays as it is.
export async function recordInBasket(store: RecipeStore, author: Author, supermarket: string, filled: FilledItem[]): Promise<void> {
	await store.update(author, async (tx) => {
		const { aisles, atHome, inBasket } = await buildView(store, tx, new Date());
		const onList = [...aisles.flatMap((aisle) => aisle.items), ...atHome, ...inBasket].filter((item) => !item.checked);
		const lines = filled.flatMap(({ key, quantities, optionalQuantities }) => {
			const item = onList.find((each) => each.key === key);
			if (!item) return [];
			const amounts = addQuantities([...quantities, ...optionalQuantities].map((text) => parseQuantity(text)));
			return (amounts.length === 0 ? [null] : amounts).map((quantity) => addedLine(supermarket, item.name, quantity));
		});
		if (lines.length > 0) await tx.append(SHOPPING_IN_BASKET, lines.join(''), 'Mark items as in basket');
	});
}

async function endInBasket(tx: DataEdit, item: MergedItem, message: string): Promise<void> {
	const log = parseInBasket(await tx.read(SHOPPING_IN_BASKET));
	const lines = item.names.flatMap((name) => [...(log.get(name)?.keys() ?? [])].map((supermarket) => putBackLine(supermarket, name)));
	if (lines.length > 0) await tx.append(SHOPPING_IN_BASKET, lines.join(''), message);
}

function isOnlyAt({ inBasket }: ShoppingItem, supermarket: string): boolean {
	return inBasket.every((each) => each.supermarket === supermarket);
}

// Checks off the items of this supermarket that have no missing amount. An item that is also in the basket of a different
// supermarket has not arrived completely, so it gets no check-off yet.
export async function orderArrived(store: RecipeStore, author: Author, supermarket: string): Promise<ShoppingView> {
	const message = 'Check off an order that arrived';
	return change(store, author, async (tx) => {
		const { inBasket } = await buildView(store, tx, new Date());
		const complete = new Set(inBasket.filter((item) => isOnlyAt(item, supermarket)).map(({ key }) => key));
		const log = parseInBasket(await tx.read(SHOPPING_IN_BASKET));
		const aisle = indexAisle(parseAisle(await tx.read(AISLE_FILE)));
		const items = await mergedItems(store, await readList(tx), aisle);
		for (const item of items) {
			if (complete.has(item.key)) {
				await tx.append(SHOPPING_CHECKED, checkLine(item.name, true), message);
				await endInBasket(tx, item, message);
				continue;
			}
			const arrived = item.names.filter((name) => inBasketUnder(log, [name]).amounts.some((each) => each.supermarket === supermarket));
			if (arrived.length > 0) await tx.append(SHOPPING_IN_BASKET, arrived.map((name) => arrivedLine(supermarket, name)).join(''), message);
		}
	});
}

export async function putBack(store: RecipeStore, author: Author, key: string): Promise<ShoppingView> {
	return change(store, author, async (tx) => {
		const { item } = await itemByKey(store, tx, key);
		await endInBasket(tx, item, 'Put an item back on the shopping list');
	});
}

// A check-off goes under the name of the shopping item. An uncheck goes under every merged name,
// so it also undoes a check-off that another user made under a synonym.
export async function check(store: RecipeStore, author: Author, key: string): Promise<ShoppingView> {
	return change(store, author, async (tx) => {
		const { item } = await itemByKey(store, tx, key);
		await tx.append(SHOPPING_CHECKED, checkLine(item.name, true), 'Check off shopping');
		await endInBasket(tx, item, 'Check off shopping');
	});
}

export async function uncheck(store: RecipeStore, author: Author, key: string): Promise<ShoppingView> {
	return change(store, author, async (tx) => {
		const { item } = await itemByKey(store, tx, key);
		await tx.append(SHOPPING_CHECKED, item.names.map((name) => checkLine(name, false)).join(''), 'Uncheck shopping');
		await endInBasket(tx, item, 'Uncheck shopping');
	});
}

export async function clear(store: RecipeStore, author: Author): Promise<ShoppingView> {
	return change(
		store,
		author,
		async (tx) => {
			await tx.write(SHOPPING_LIST, '', 'Clear the shopping list');
			await tx.write(SHOPPING_CHECKED, '', 'Clear the shopping list');
			if (tx.exists(SHOPPING_IN_BASKET)) await tx.write(SHOPPING_IN_BASKET, '', 'Clear the shopping list');
		},
		'now'
	);
}

// Also drops check-offs and in-basket lines for things no longer on the list, so the logs stay short.
export async function removeChecked(store: RecipeStore, author: Author): Promise<ShoppingView> {
	return change(
		store,
		author,
		async (tx) => {
			const state = parseChecked(await tx.read(SHOPPING_CHECKED));
			const aisle = indexAisle(parseAisle(await tx.read(AISLE_FILE)));
			const all = await readList(tx);
			const before = await mergedItems(store, all, aisle);
			const checked = new Set(before.filter((item) => isChecked(item, state)).flatMap((item) => item.names));
			const entries = all.filter((entry) => entry.kind !== 'item' || !checked.has(normalizeName(entry.name)));
			const message = 'Remove checked items from the shopping list';
			await writeList(tx, entries, message);
			const after = await mergedItems(store, entries, aisle);
			const names = after.flatMap((item) => item.names);
			await tx.write(SHOPPING_CHECKED, compactChecked(state, names), message);
			if (tx.exists(SHOPPING_IN_BASKET)) {
				await tx.write(SHOPPING_IN_BASKET, compactInBasket(await tx.read(SHOPPING_IN_BASKET), names), message);
			}
		},
		'now'
	);
}

// Puts the shopping item in the aisle under its name, so a common name takes its synonyms along.
export async function moveToAisle(store: RecipeStore, author: Author, key: string, aisle: string): Promise<ShoppingView> {
	return change(store, author, async (tx) => {
		const { item } = await itemByKey(store, tx, key);
		await putInAisle(tx, item.name, aisle);
	});
}
