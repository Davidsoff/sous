import type { ShoppingItem } from '../../cooklang/shopping-view';
import type { Product, ReviewItem } from '../../cooklang/supermarket';
import type { ProductCatalog } from './adapter';
import { rankProducts } from './ranking';

// One proposal and the next best three.
const MAX_PROPOSALS = 4;
const MAX_RESULTS = 20;

async function bestProducts(
	catalog: ProductCatalog,
	item: ShoppingItem,
	words: string,
	isOrganicFirst: boolean,
	max: number
): Promise<Product[]> {
	return rankProducts(await catalog.search(words), { words, item, isOrganicFirst }).slice(0, max);
}

export function searchResults(catalog: ProductCatalog, item: ShoppingItem, words: string, isOrganicFirst: boolean): Promise<Product[]> {
	return bestProducts(catalog, item, words, isOrganicFirst, MAX_RESULTS);
}

export type ProductChoice = Pick<ReviewItem, 'product' | 'proposals' | 'goneProduct'>;

// `match` is the product match of the item. Without a catalog, Sous cannot know that a product is gone.
export async function productChoice(
	catalog: ProductCatalog | null,
	item: ShoppingItem,
	match: Product | null,
	isOrganicFirst: boolean
): Promise<ProductChoice> {
	if (!catalog) return { product: match, proposals: [], goneProduct: null };
	const found = match && (await catalog.find(match.id));
	// Only a product from the catalog has a pack size. A pasted address without one can be a product that the catalog never had.
	if (match && (found || match.packSize === null)) {
		return { product: { ...match, ...(found?.price !== undefined && { price: found.price }) }, proposals: [], goneProduct: null };
	}
	const proposals = await bestProducts(catalog, item, item.name, isOrganicFirst, MAX_PROPOSALS);
	return { product: null, proposals, goneProduct: match?.name ?? null };
}
