import { parseHouseholdSettings } from '../../cooklang/household';
import type { ShoppingItem } from '../../cooklang/shopping-view';
import {
	isSupermarketId,
	SUPERMARKETS,
	type BasketFill,
	type BasketReview,
	type NeededItem,
	type PicnicStatus,
	type ReviewedItem,
	type SupermarketChoice,
	type SupermarketId
} from '../../cooklang/supermarket';
import type { Author } from '../git';
import { InputError } from '../input';
import { changeHouseholdSettings, readHouseholdSettings } from '../services/household';
import { markInBasket, shoppingView } from '../shopping';
import { StoreError, type RecipeStore } from '../store';
import type { WebLinks } from './adapter';
import { ADAPTERS } from './adapters';
import { productsToFill, requireSameList } from './fill';
import { matchFinder, saveMatch, saveNeverHere } from './matches';
import type { PicnicConnection } from './picnic-connection';
import { itemsToBuy, reviewItems } from './review';

export { openPicnicConnection, type PicnicConnection } from './picnic-connection';

export async function supermarketChoices(store: RecipeStore): Promise<SupermarketChoice[]> {
	const { settings } = await readHouseholdSettings(store);
	return SUPERMARKETS.map((id) => {
		return {
			id,
			name: ADAPTERS[id].name,
			on: settings.supermarkets.includes(id),
			hasReview: ADAPTERS[id].hasReview
		};
	});
}

export async function setSupermarket(store: RecipeStore, author: Author, id: SupermarketId, isOn: boolean): Promise<void> {
	await changeHouseholdSettings(
		store,
		author,
		(current) => {
			const turnedOn = new Set(parseHouseholdSettings(current).supermarkets);
			if (isOn) turnedOn.add(id);
			else turnedOn.delete(id);
			return { supermarkets: [...turnedOn] };
		},
		`Turn ${isOn ? 'on' : 'off'} ${ADAPTERS[id].name}`
	);
}

// Each operation for one supermarket starts here, so Sous sends nothing to a supermarket that is off.
async function requireOn(store: RecipeStore, id: string): Promise<SupermarketId> {
	if (!isSupermarketId(id)) throw new StoreError(`Sous has no supermarket "${id}"`, 404);
	const { settings, error } = await readHouseholdSettings(store);
	if (!settings.supermarkets.includes(id)) throw new StoreError(error ?? `${ADAPTERS[id].name} is off. Turn it on in Settings.`, 409);
	return id;
}

// For the operations of the review, before they change anything.
async function requireReview(store: RecipeStore, supermarket: string): Promise<SupermarketId> {
	const id = await requireOn(store, supermarket);
	if (!ADAPTERS[id].hasReview) throw new StoreError(`Sous cannot fill a basket at ${ADAPTERS[id].name} yet`, 409);
	return id;
}

function requireWebLinks(id: SupermarketId): WebLinks {
	const { name, webLinks } = ADAPTERS[id];
	if (!webLinks) throw new StoreError(`Sous cannot fill a basket at ${name} yet`, 409);
	return webLinks;
}

async function requireItemToBuy(store: RecipeStore, key: string): Promise<ShoppingItem> {
	const item = itemsToBuy(await shoppingView(store)).find((each) => each.key === key);
	if (!item) throw new StoreError('That item is no longer left to buy', 404);
	return item;
}

export async function basketReview(store: RecipeStore, supermarket: string): Promise<BasketReview> {
	const id = await requireReview(store, supermarket);
	const matchOf = await matchFinder(store, id);
	return { supermarket: { id, name: ADAPTERS[id].name }, items: reviewItems(await shoppingView(store), matchOf) };
}

// Saves the product of a pasted address as the product match of the shopping item. Gives the new review.
export async function matchProduct(
	store: RecipeStore,
	author: Author,
	supermarket: string,
	key: string,
	address: string
): Promise<BasketReview> {
	const id = await requireOn(store, supermarket);
	const { name } = ADAPTERS[id];
	const { productAt, exampleAddress } = requireWebLinks(id);
	const product = productAt(address);
	if (!product) {
		throw new InputError(
			`This is not the address of a product at ${name}. Open the page of the product and copy its address, for example ${exampleAddress}.`
		);
	}
	const item = await requireItemToBuy(store, key);
	await saveMatch(store, author, id, item.name, product, `Match ${item.name} with ${product.name} at ${name}`);
	return basketReview(store, id);
}

// Marks the ingredient of a shopping item as never bought at this supermarket, or removes the mark. Gives the new review.
export async function setNeverHere(
	store: RecipeStore,
	author: Author,
	supermarket: string,
	key: string,
	isNeverHere: boolean
): Promise<BasketReview> {
	const id = await requireReview(store, supermarket);
	const { name } = await requireItemToBuy(store, key);
	const message = isNeverHere ? `Never buy ${name} at ${ADAPTERS[id].name}` : `Buy ${name} at ${ADAPTERS[id].name} again`;
	await saveNeverHere(store, author, id, name, isNeverHere, message);
	return basketReview(store, id);
}

// `reviewed` has each item of the review, also the deselected ones. Sous sends nothing itself: the user opens the links.
export async function fillBasket(store: RecipeStore, supermarket: string, reviewed: ReviewedItem[]): Promise<BasketFill> {
	const id = await requireOn(store, supermarket);
	const { linksFor } = requireWebLinks(id);
	const packs = productsToFill(reviewed);
	requireSameList(reviewed, itemsToBuy(await shoppingView(store)));
	return { links: linksFor(packs) };
}

// The user says that the products are in the basket. `filled` has the selected items of the fill. Gives the new review.
export async function confirmFill(store: RecipeStore, author: Author, supermarket: string, filled: NeededItem[]): Promise<BasketReview> {
	const id = await requireReview(store, supermarket);
	await markInBasket(store, author, id, filled);
	return basketReview(store, id);
}

export function picnicStatus(picnic: PicnicConnection): PicnicStatus {
	return picnic.status();
}

export async function connectPicnic(store: RecipeStore, picnic: PicnicConnection, email: string, password: string): Promise<void> {
	await requireOn(store, 'picnic');
	await picnic.connect(email, password);
}

export async function confirmPicnicCode(store: RecipeStore, picnic: PicnicConnection, code: string): Promise<void> {
	await requireOn(store, 'picnic');
	await picnic.confirmCode(code);
}

// Works also while Picnic is off, so that a user can always delete the session key.
export async function disconnectPicnic(picnic: PicnicConnection): Promise<void> {
	await picnic.disconnect();
}
