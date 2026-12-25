import type { BasketLink, Product } from '../../cooklang/supermarket';
import type { PicnicConnection } from './picnic-connection';
import type { ProductFile } from './product-file';

// The outside sources of products. The app context has them.
export interface ProductSources {
	productFile: ProductFile;
	picnic: PicnicConnection;
}

// The products that Sous can search at one supermarket now.
export interface ProductCatalog {
	// True if the catalog has each product, so a product that is not in it is gone.
	isComplete: boolean;
	// Gives at least each product with the words in its name. The ranking leaves out the others. Null when Sous must ask the
	// supermarket, because a review never does that.
	known: (words: string) => Iterable<Product> | null;
	// The same products. Asks the supermarket if necessary.
	search: (words: string) => Promise<Iterable<Product>>;
	find: (id: string) => Promise<Product | undefined>;
}

// `problem` says why there is no catalog, or why a search cannot work now.
export type CatalogResult = ({ catalog: ProductCatalog; problem: string | null } | { catalog: null; problem: string }) & {
	// ISO time. The supermarket blocked Sous, and Sous sends nothing to it before this time.
	blockedUntil: string | null;
};

type OpenCatalog = (sources: ProductSources) => Promise<CatalogResult>;

// A product with the packs for all its shopping items in the review.
export interface ProductToFill {
	productId: string;
	packCount: number;
}

// For a supermarket with a web link that puts products in the basket of the user.
interface WebLinks {
	// The product of a pasted address, or null when it is not the address of a product.
	productAt: (address: string) => Product | null;
	exampleAddress: string;
	linksFor: (packs: ProductToFill[]) => BasketLink[];
}

// For a supermarket where Sous puts the products in the basket itself.
interface DirectBasket {
	// Runs one fill at a time. The next fill starts when this one ends.
	inTurn: <T>(sources: ProductSources, fill: () => Promise<T>) => Promise<T>;
	// Null when the product is in the basket. Text when the supermarket refused only this product. Each error ends the fill.
	add: (sources: ProductSources, packs: ProductToFill) => Promise<string | null>;
}

// All that the other files of this module know about one supermarket.
export type SupermarketAdapter = {
	name: string;
	openCatalog: OpenCatalog;
} & ({ webLinks: WebLinks; directBasket?: never } | { webLinks?: never; directBasket: DirectBasket });
