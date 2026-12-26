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

function proposalsFor(catalog: ProductCatalog, item: ShoppingItem, isOrganicFirst: boolean): Product[] | null {
	const products = catalog.known(item.name);
	return products && rankProducts(products, { words: item.name, item, isOrganicFirst }).slice(0, MAX_PROPOSALS);
}

export type ProductChoice = Pick<ReviewItem, 'product' | 'neverHere' | 'proposals' | 'goneProduct'>;

// A marked item gets proposals too, because a user can select it. Without a catalog, Sous cannot know that a product is gone.
export async function productChoice(
	catalog: ProductCatalog | null,
	item: ShoppingItem,
	{ match, neverHere }: ReturnType<MatchFinder>,
	isOrganicFirst: boolean
): Promise<ProductChoice> {
	if (!catalog) return { product: match?.product ?? null, neverHere, proposals: [], goneProduct: null };
	const found = match && (await catalog.find(match.product.id));
	if (match && (found || match.isFromAddress || !catalog.isComplete)) {
		const product = { ...match.product, ...(found?.price !== undefined && { price: found.price }) };
		return { product, neverHere, proposals: [], goneProduct: null };
	}
	return { product: null, neverHere, proposals: proposalsFor(catalog, item, isOrganicFirst), goneProduct: match?.product.name ?? null };
}
