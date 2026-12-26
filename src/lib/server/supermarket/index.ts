import type { ProductMatch } from '../../cooklang/product-matches';
import {
	isSupermarketId,
	SUPERMARKETS,
	type BasketFill,
	type BasketReview,
	type DirectFill,
	type FilledItem,
	type PicnicStatus,
	type ProductSearch,
	type ReviewedItem,
	type SupermarketChoice,
	type SupermarketId
} from '../../cooklang/supermarket';
import type { Author } from '../git';
import { errorMessage } from '../errors';
import { InputError } from '../input';
import type { ShoppingItem } from '../../cooklang/shopping-view';
import { changeHouseholdSettings, readHouseholdSettings } from '../services/household';
import { itemsToBuy, markInBasket, recordInBasket, shoppingView } from '../shopping';
import { StoreError, type RecipeStore } from '../store';
import type { ProductCatalog, ProductSources, ProductToFill } from './adapter';
import { ADAPTERS } from './adapters';
import { fillDirectly, productsToFill, requireSameList } from './fill';
import { matchFinder, saveMatch, saveNeverHere } from './matches';
import { productChoice, searchByName, searchResults } from './proposals';
import type { PicnicConnection } from './picnic-connection';
import { reviewItems } from './review';

export { openPicnicConnection, type PicnicConnection } from './picnic-connection';
export { createProductFile } from './product-file';
export type { ProductSources } from './adapter';

export async function supermarketChoices(store: RecipeStore): Promise<SupermarketChoice[]> {
	const { settings } = await readHouseholdSettings(store);
	return SUPERMARKETS.map((id) => ({ id, name: ADAPTERS[id].name, on: settings.supermarkets.includes(id) }));
}

export async function setSupermarket(store: RecipeStore, author: Author, id: SupermarketId, isOn: boolean): Promise<void> {
	await changeHouseholdSettings(
		store,
		author,
		({ supermarkets }) => {
			const turnedOn = new Set(supermarkets);
			if (isOn) turnedOn.add(id);
			else turnedOn.delete(id);
			return { supermarkets: [...turnedOn] };
		},
		`Turn ${isOn ? 'on' : 'off'} ${ADAPTERS[id].name}`,
		'supermarkets'
	);
}

// Each operation that can send a request to a supermarket starts here, except the sign-out at Picnic.
async function requireOn(store: RecipeStore, id: string): Promise<SupermarketId> {
	if (!isSupermarketId(id)) throw new StoreError(`Sous has no supermarket "${id}"`, 404);
	const { settings, error } = await readHouseholdSettings(store, 'supermarkets');
	if (!settings.supermarkets.includes(id)) throw new StoreError(error ?? `${ADAPTERS[id].name} is off. Turn it on in Settings.`, 409);
	return id;
}

async function isOrganicPreferred(store: RecipeStore): Promise<boolean> {
	const { settings } = await readHouseholdSettings(store);
	return settings.preferOrganic;
}

async function requireItemToBuy(store: RecipeStore, key: string): Promise<ShoppingItem> {
	const item = itemsToBuy(await shoppingView(store)).find((each) => each.key === key);
	if (!item) throw new StoreError('That item is no longer left to buy', 404);
	return item;
}

export async function basketReview(store: RecipeStore, sources: ProductSources, supermarket: string): Promise<BasketReview> {
	const id = await requireOn(store, supermarket);
	const { name, webLinks, openCatalog } = ADAPTERS[id];
	const matchOf = await matchFinder(store, id);
	const { catalog, problem, blockedUntil } = await openCatalog(sources);
	const isOrganicFirst = await isOrganicPreferred(store);
	const items = await reviewItems(await shoppingView(store), (item) => productChoice(catalog, item, matchOf(item.name), isOrganicFirst));
	return { supermarket: { id, name }, items, proposalProblem: problem, blockedUntil, takesAddress: webLinks !== undefined };
}

// Saves the product match of a shopping item. Gives the new review.
async function confirmProduct(
	store: RecipeStore,
	sources: ProductSources,
	author: Author,
	id: SupermarketId,
	item: ShoppingItem,
	match: ProductMatch
): Promise<BasketReview> {
	await saveMatch(store, author, id, item.name, match, `Match ${item.name} with ${match.product.name} at ${ADAPTERS[id].name}`);
	return basketReview(store, sources, id);
}

// For the product of a pasted address. A product in the catalog gets its name and its pack size from there.
export async function matchProduct(
	store: RecipeStore,
	sources: ProductSources,
	author: Author,
	supermarket: string,
	key: string,
	address: string
): Promise<BasketReview> {
	const id = await requireOn(store, supermarket);
	const { name, webLinks, openCatalog } = ADAPTERS[id];
	if (!webLinks) throw new StoreError(`${name} has no product addresses. Search for the product instead.`, 409);
	const { productAt, exampleAddress } = webLinks;
	const product = productAt(address);
	if (!product) {
		throw new InputError(
			`This is not the address of a product at ${name}. Open the page of the product and copy its address, for example ${exampleAddress}.`
		);
	}
	const item = await requireItemToBuy(store, key);
	const { catalog } = await openCatalog(sources);
	const found = await catalog?.find(product.id);
	return confirmProduct(store, sources, author, id, item, { product: found ?? product, isFromAddress: !found });
}

async function requireCatalog(id: SupermarketId, sources: ProductSources): Promise<ProductCatalog> {
	const { catalog, problem } = await ADAPTERS[id].openCatalog(sources);
	if (!catalog) throw new StoreError(problem, 502);
	return catalog;
}

// For a proposal or a search result.
export async function acceptProduct(
	store: RecipeStore,
	sources: ProductSources,
	author: Author,
	supermarket: string,
	key: string,
	productId: string
): Promise<BasketReview> {
	const id = await requireOn(store, supermarket);
	const item = await requireItemToBuy(store, key);
	const catalog = await requireCatalog(id, sources);
	const product = await catalog.find(productId);
	if (!product) {
		throw new StoreError(
			catalog.isComplete
				? `${ADAPTERS[id].name} no longer has that product. Choose a different one.`
				: 'Sous no longer has this search result. Search for the product again.',
			404
		);
	}
	return confirmProduct(store, sources, author, id, item, { product, isFromAddress: false });
}

// The ranking needs the amounts of the shopping item. Without words, Sous searches with the common name and then the synonyms.
export async function searchProducts(
	store: RecipeStore,
	sources: ProductSources,
	supermarket: string,
	key: string,
	words: string | null
): Promise<ProductSearch> {
	const id = await requireOn(store, supermarket);
	const item = await requireItemToBuy(store, key);
	const catalog = await requireCatalog(id, sources);
	const isOrganicFirst = await isOrganicPreferred(store);
	if (words !== null) return { products: await searchResults(catalog, item, words, isOrganicFirst) };
	const matchOf = await matchFinder(store, id);
	return { products: await searchByName(catalog, item, matchOf(item.name).names, isOrganicFirst) };
}

// Marks the ingredient of a shopping item as never bought at this supermarket, or removes the mark. Gives the new review.
export async function setNeverHere(
	store: RecipeStore,
	sources: ProductSources,
	author: Author,
	supermarket: string,
	key: string,
	isNeverHere: boolean
): Promise<BasketReview> {
	const id = await requireOn(store, supermarket);
	const { name } = await requireItemToBuy(store, key);
	const message = isNeverHere ? `Never buy ${name} at ${ADAPTERS[id].name}` : `Buy ${name} at ${ADAPTERS[id].name} again`;
	await saveNeverHere(store, author, id, name, isNeverHere, message);
	return basketReview(store, sources, id);
}

// `reviewed` has each item of the review, also the deselected ones. With web links, Sous sends nothing itself: the user opens the links.
export async function fillBasket(
	store: RecipeStore,
	sources: ProductSources,
	author: Author,
	supermarket: string,
	reviewed: ReviewedItem[]
): Promise<BasketFill | DirectFill> {
	const id = await requireOn(store, supermarket);
	const { name, webLinks, directBasket } = ADAPTERS[id];
	const packs = productsToFill(reviewed);
	const checkList = async () => {
		requireSameList(reviewed, itemsToBuy(await shoppingView(store)));
	};
	if (webLinks) {
		await checkList();
		return { links: webLinks.linksFor(packs) };
	}
	const save = async ({ productId }: ProductToFill) => {
		try {
			await recordInBasket(
				store,
				author,
				id,
				reviewed.filter((item) => item.productId === productId)
			);
		} catch (error) {
			console.error(`Sous could not save the in-basket state of a product at ${name}: ${errorMessage(error)}`);
			throw new StoreError(
				`${name} put this product in the basket, but Sous could not save that. Check the basket at ${name} before you fill it again.`,
				500
			);
		}
	};
	return directBasket.inTurn(sources, async () => {
		// While this fill waited, a user can have turned the supermarket off, and a different fill can have filled the same items.
		await requireOn(store, id);
		await checkList();
		const add = async (each: ProductToFill) => {
			await requireOn(store, id);
			return directBasket.add(sources, each);
		};
		return fillDirectly(packs, { add, save });
	});
}

// The user says that the products are in the basket. `filled` has the selected items of the fill. Gives the new review.
export async function confirmFill(
	store: RecipeStore,
	sources: ProductSources,
	author: Author,
	supermarket: string,
	filled: FilledItem[]
): Promise<BasketReview> {
	const id = await requireOn(store, supermarket);
	const { name, webLinks } = ADAPTERS[id];
	// Only the user knows what a web link put in the basket.
	if (!webLinks) throw new StoreError(`A fill at ${name} marks the items as in basket itself.`, 409);
	await markInBasket(store, author, id, filled);
	return basketReview(store, sources, id);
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
