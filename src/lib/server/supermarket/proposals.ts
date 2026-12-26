import type { ShoppingItem } from '../../cooklang/shopping-view';
import { MAX_PROPOSALS, type Product, type ReviewItem } from '../../cooklang/supermarket';
import type { ProductCatalog } from './adapter';
import type { MatchFinder } from './matches';
import { rankProducts } from './ranking';

const MAX_RESULTS = 20;

export async function searchResults(
	catalog: ProductCatalog,
	item: ShoppingItem,
	words: string,
	isOrganicFirst: boolean
): Promise<Product[]> {
	return rankProducts(await catalog.search(words), { words, item, isOrganicFirst }).slice(0, MAX_RESULTS);
}

// `names` has the common name and then the synonyms. The first name with a product gives the products.
export async function searchByName(
	catalog: ProductCatalog,
	item: ShoppingItem,
	names: string[],
	isOrganicFirst: boolean
): Promise<Product[]> {
	for (const name of names) {
		const products = await searchResults(catalog, item, name, isOrganicFirst);
		if (products.length > 0) return products;
	}
	return [];
}

// The same, but only with the products that Sous knows. Null when Sous must ask the supermarket.
function proposalsFor(catalog: ProductCatalog, item: ShoppingItem, names: string[], isOrganicFirst: boolean): Product[] | null {
	for (const name of names) {
		const known = catalog.known(name);
		if (!known) return null;
		const products = rankProducts(known, { words: name, item, isOrganicFirst });
		if (products.length > 0) return products.slice(0, MAX_PROPOSALS);
	}
	return [];
}

export type ProductChoice = Pick<ReviewItem, 'product' | 'neverHere' | 'proposals' | 'goneProduct'>;

// A marked item gets proposals too, because a user can select it. Without a catalog, Sous cannot know that a product is gone.
export async function productChoice(
	catalog: ProductCatalog | null,
	item: ShoppingItem,
	{ names, match, neverHere }: ReturnType<MatchFinder>,
	isOrganicFirst: boolean
): Promise<ProductChoice> {
	if (!catalog) return { product: match?.product ?? null, neverHere, proposals: [], goneProduct: null };
	const found = match && (await catalog.find(match.product.id));
	if (match && (found || match.isFromAddress || !catalog.isComplete)) {
		const product = { ...match.product, ...(found?.price !== undefined && { price: found.price }) };
		return { product, neverHere, proposals: [], goneProduct: null };
	}
	return {
		product: null,
		neverHere,
		proposals: proposalsFor(catalog, item, names, isOrganicFirst),
		goneProduct: match?.product.name ?? null
	};
}
