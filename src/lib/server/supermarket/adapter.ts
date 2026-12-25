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

export type OpenCatalog = (sources: ProductSources) => Promise<CatalogResult>;

// A product with the packs of all its rows in the review.
export interface ProductPacks {
	productId: string;
	packCount: number;
}

// For a supermarket with a web link that puts products in the basket of the user.
export interface WebLinks {
	// The product of a pasted address, or null when it is not the address of a product.
	productAt: (address: string) => Product | null;
	exampleAddress: string;
	linksFor: (packs: ProductPacks[]) => BasketLink[];
}

// All that the other files of this module know about one supermarket.
export interface SupermarketAdapter {
	name: string;
	openCatalog: OpenCatalog;
	// Without it, Sous cannot fill a basket there yet.
	webLinks?: WebLinks;
}
