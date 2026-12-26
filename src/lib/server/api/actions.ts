import { parseRecipe } from '../cooklang/parse';
import type { Author } from '../git';
import { asObject, hasFlag, integer, InputError, oneOf, optionalText, quantity, text, textList, type Body } from '../input';
import { fileNameFor, recipePath } from '../paths';
import type { RecipeStore } from '../store';
import { addToPlan, checkDate, moveInPlan, removeFromPlan, setDinnerServings } from '../services/plan';
import { setPantrySubtraction, setPreferOrganic } from '../services/household';
import { deletePantryItem, saveAisleText, savePantryItem, setAisle, type PantryView } from '../services/pantry';
import {
	addLooseItems,
	addRecipes,
	check,
	clear,
	moveToAisle,
	orderArrived,
	putBack,
	removeChecked,
	removeEntry,
	removeLooseItem,
	setQuantity,
	uncheck
} from '../shopping';
import {
	acceptProduct,
	confirmFill,
	confirmPicnicCode,
	connectPicnic,
	disconnectPicnic,
	fillBasket,
	matchProduct,
	searchProducts,
	setNeverHere,
	setSupermarket,
	type PicnicConnection,
	type ProductSources
} from '../supermarket';
import { MAX_SERVINGS } from '../../cooklang/dinner';
import { PANTRY_SUBTRACTION_MODES } from '../../cooklang/household';
import { mealLabelProblem } from '../../cooklang/menu';
import { MAX_PACK_COUNT, MIN_PACK_COUNT } from '../../cooklang/pack-count';
import { parsePantryDate, type PantryItem } from '../../cooklang/pantry';
import type { ShoppingView } from '../../cooklang/shopping-view';
import {
	SUPERMARKETS,
	type BasketFill,
	type BasketReview,
	type DirectFill,
	type FilledItem,
	type ProductSearch,
	type ReviewedItem
} from '../../cooklang/supermarket';

const MAX_RECIPE = 500_000;

export function freePath(store: RecipeStore, folder: string | null, title: string): string {
	const base = fileNameFor(title);
	const prefix = folder?.trim() ? `${recipePath(folder)}/` : '';
	for (let n = 1; ; n++) {
		const name = n === 1 ? base : `${base} ${String(n)}`;
		const path = recipePath(`${prefix}${name}`);
		if (!store.exists(path)) return path;
	}
}

export async function createRecipe(store: RecipeStore, author: Author, body: Body) {
	const content = text(body, 'text', { max: MAX_RECIPE });
	const explicit = optionalText(body, 'path', { max: 1000 });
	const title = optionalText(body, 'title', { max: 300 }) ?? parseRecipe(content).meta.title ?? '';
	const path = explicit ? recipePath(explicit) : freePath(store, optionalText(body, 'folder', { max: 800 }), title);
	return store.save(path, content, author, { message: optionalText(body, 'message', { max: 500 }) });
}

export async function updateRecipe(store: RecipeStore, author: Author, path: string, body: Body) {
	const content = text(body, 'text', { max: MAX_RECIPE });
	const target = optionalText(body, 'path', { max: 1000 }) ?? path;
	return store.save(target, content, author, { previousPath: path, message: optionalText(body, 'message', { max: 500 }) });
}

function itemKey(body: Body): string {
	return text(body, 'key', { max: 1000 });
}

const SHOPPING_ACTIONS = [
	'add-recipes',
	'add-items',
	'update',
	'remove',
	'remove-loose-item',
	'check',
	'order-arrived',
	'put-back',
	'move-to-aisle',
	'clear',
	'remove-checked'
] as const;

export async function shoppingAction(store: RecipeStore, author: Author, body: Body): Promise<ShoppingView> {
	switch (oneOf(body, 'action', SHOPPING_ACTIONS)) {
		case 'add-recipes': {
			const { recipes: list } = body;
			if (!Array.isArray(list) || list.length === 0 || list.length > 100) throw new InputError('"recipes" must list 1 to 100 recipes');
			const refs = list.map((item) => {
				const ref = asObject(item, 'Each recipe');
				return { path: text(ref, 'path', { max: 1000 }), quantity: quantity(ref, 'quantity') };
			});
			return addRecipes(store, author, refs);
		}
		case 'add-items': {
			return addLooseItems(
				store,
				author,
				textList(body, 'items', 200).map((item) => item.slice(0, 300))
			);
		}
		case 'update': {
			return setQuantity(store, author, integer(body, 'index'), quantity(body, 'quantity'));
		}
		case 'remove': {
			return removeEntry(store, author, integer(body, 'index'));
		}
		case 'remove-loose-item': {
			return removeLooseItem(store, author, itemKey(body));
		}
		case 'check': {
			const key = itemKey(body);
			return hasFlag(body, 'checked') ? check(store, author, key) : uncheck(store, author, key);
		}
		case 'order-arrived': {
			return orderArrived(store, author, text(body, 'supermarket', { max: 100 }));
		}
		case 'put-back': {
			return putBack(store, author, itemKey(body));
		}
		case 'move-to-aisle': {
			return moveToAisle(store, author, itemKey(body), text(body, 'aisle', { max: 100 }));
		}
		case 'clear': {
			return clear(store, author);
		}
		case 'remove-checked': {
			return removeChecked(store, author);
		}
	}
}

const PLAN_ACTIONS = ['add', 'remove', 'move', 'set-dinner-servings'] as const;

function optionalServings(body: Body): number | null {
	const { servings: given } = body;
	if (given === undefined || given === null) return null;
	const servings = integer(body, 'servings', 1);
	if (servings > MAX_SERVINGS) throw new InputError(`"servings" must be ${String(MAX_SERVINGS)} or less`);
	return servings;
}

function mealLabel(body: Body, key: string): string | null {
	const label = optionalText(body, key, { max: 1000 });
	const problem = mealLabelProblem(label);
	if (problem) throw new InputError(`"${key}": ${problem}`);
	return label;
}

export async function planAction(store: RecipeStore, author: Author, plansDirectory: string, body: Body): Promise<void> {
	switch (oneOf(body, 'action', PLAN_ACTIONS)) {
		case 'add': {
			const date = checkDate(text(body, 'date', { max: 10 }));
			const label = mealLabel(body, 'label');
			const path = optionalText(body, 'path', { max: 1000 });
			const amount = quantity(body, 'quantity');
			const entry = path
				? { kind: 'recipe' as const, path, quantity: amount }
				: {
						kind: 'ingredient' as const,
						name: text(body, 'name', { max: 200 })
							.replaceAll(/[\n,@\{\}]/gv, ' ')
							.trim(),
						quantity: amount
					};
			return addToPlan(store, author, plansDirectory, date, label, entry);
		}
		case 'remove': {
			await removeFromPlan(
				store,
				author,
				plansDirectory,
				checkDate(text(body, 'date', { max: 10 })),
				integer(body, 'meal'),
				integer(body, 'entry')
			);
			return;
		}
		case 'move': {
			const from = { date: checkDate(text(body, 'date', { max: 10 })), meal: integer(body, 'meal'), entry: integer(body, 'entry') };
			const to = { date: checkDate(text(body, 'toDate', { max: 10 }), 'toDate'), label: mealLabel(body, 'toLabel') };
			return moveInPlan(store, author, plansDirectory, from, to);
		}
		case 'set-dinner-servings': {
			const week = text(body, 'week', { max: 8 });
			const date = optionalText(body, 'date', { max: 10 });
			return setDinnerServings(store, author, plansDirectory, week, date === null ? null : checkDate(date), optionalServings(body));
		}
	}
}

const PANTRY_ACTIONS = ['save', 'delete', 'aisles', 'set-aisle'] as const;

function pantryItem(body: Body): PantryItem {
	const date = (key: string) => {
		const value = optionalText(body, key, { max: 20 });
		const isValid =
			value === null || (/^(?:\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4})$/v.test(value.trim()) && parsePantryDate(value) !== null);
		if (!isValid) throw new InputError(`"${key}" must be a real date like 2026-12-04 or 04.12.2026`);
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
	const { original: given } = body;
	if (given === undefined || given === null) return null;
	const value = asObject(given, '"original"');
	return { name: text(value, 'name', { max: 200 }), section: text(value, 'section', { max: 100 }) };
}

export async function pantryAction(store: RecipeStore, author: Author, body: Body): Promise<PantryView> {
	switch (oneOf(body, 'action', PANTRY_ACTIONS)) {
		case 'save': {
			const { item } = body;
			return savePantryItem(store, author, pantryItem(item === undefined ? {} : asObject(item, '"item"')), original(body));
		}
		case 'delete': {
			return deletePantryItem(store, author, { name: text(body, 'name', { max: 200 }), section: text(body, 'section', { max: 100 }) });
		}
		case 'aisles': {
			return saveAisleText(store, author, text(body, 'text', { max: 200_000, allowEmpty: true }));
		}
		case 'set-aisle': {
			return setAisle(store, author, text(body, 'ingredient', { max: 200 }), text(body, 'aisle', { max: 100 }));
		}
	}
}

const SETTINGS_ACTIONS = [
	'set-pantry-subtraction',
	'set-supermarket',
	'set-prefer-organic',
	'connect-picnic',
	'confirm-picnic-code',
	'disconnect-picnic'
] as const;

export async function settingsAction(store: RecipeStore, picnic: PicnicConnection, author: Author, body: Body): Promise<void> {
	switch (oneOf(body, 'action', SETTINGS_ACTIONS)) {
		case 'set-pantry-subtraction': {
			return setPantrySubtraction(store, author, oneOf(body, 'mode', PANTRY_SUBTRACTION_MODES));
		}
		case 'set-supermarket': {
			return setSupermarket(store, author, oneOf(body, 'supermarket', SUPERMARKETS), hasFlag(body, 'on'));
		}
		case 'set-prefer-organic': {
			return setPreferOrganic(store, author, hasFlag(body, 'on'));
		}
		case 'connect-picnic': {
			// Not trimmed: a password can start or end with a space.
			const password = text(body, 'password', { max: 1000 });
			return connectPicnic(store, picnic, text(body, 'email', { max: 320 }).trim(), password);
		}
		case 'confirm-picnic-code': {
			return confirmPicnicCode(store, picnic, text(body, 'code', { max: 20 }).replaceAll(/\s/gv, ''));
		}
		case 'disconnect-picnic': {
			return disconnectPicnic(picnic);
		}
	}
}

const SUPERMARKET_ACTIONS = ['match', 'accept', 'search', 'set-never-here', 'fill', 'confirm'] as const;

function itemsOf({ items }: Body): Body[] {
	if (!Array.isArray(items) || items.length === 0 || items.length > 2000) throw new InputError('"items" must list 1 to 2000 items');
	return items.map((item) => asObject(item, 'Each item'));
}

function filledItem(item: Body): FilledItem {
	return { key: itemKey(item), quantities: textList(item, 'quantities'), optionalQuantities: textList(item, 'optionalQuantities') };
}

function reviewedItem(item: Body): ReviewedItem {
	const packCount = integer(item, 'packCount', MIN_PACK_COUNT);
	if (packCount > MAX_PACK_COUNT) throw new InputError(`"packCount" must be ${String(MAX_PACK_COUNT)} or less`);
	return {
		...filledItem(item),
		productId: optionalText(item, 'productId', { max: 100 }),
		packCount
	};
}

export async function supermarketAction(
	store: RecipeStore,
	sources: ProductSources,
	author: Author,
	supermarket: string,
	body: Body
): Promise<BasketReview | ProductSearch | BasketFill | DirectFill> {
	switch (oneOf(body, 'action', SUPERMARKET_ACTIONS)) {
		case 'match': {
			return matchProduct(store, sources, author, supermarket, itemKey(body), text(body, 'address', { max: 2000 }));
		}
		case 'accept': {
			return acceptProduct(store, sources, author, supermarket, itemKey(body), text(body, 'productId', { max: 100 }));
		}
		case 'search': {
			return searchProducts(store, sources, supermarket, itemKey(body), optionalText(body, 'words', { max: 200 }));
		}
		case 'set-never-here': {
			return setNeverHere(store, sources, author, supermarket, itemKey(body), hasFlag(body, 'neverHere'));
		}
		case 'fill': {
			return fillBasket(
				store,
				sources,
				author,
				supermarket,
				itemsOf(body).map((item) => reviewedItem(item))
			);
		}
		case 'confirm': {
			return confirmFill(
				store,
				sources,
				author,
				supermarket,
				itemsOf(body).map((item) => filledItem(item))
			);
		}
	}
}
