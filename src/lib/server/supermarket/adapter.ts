import type { BasketLink, Product } from '../../cooklang/supermarket';
import type { ProductFile } from './product-file';

// The outside sources of products. The app context has them.
export interface ProductSources {
	productFile: ProductFile;
}

// The products that Sous can search at one supermarket now.
export interface ProductCatalog {
	// Gives at least each product with the words in its name. The ranking leaves out the others.
	search: (words: string) => Promise<Iterable<Product>>;
	// Undefined when the supermarket no longer has the product.
	find: (id: string) => Promise<Product | undefined>;
}

// `problem` says why there is no catalog.
export type CatalogResult = { catalog: ProductCatalog; problem: null } | { catalog: null; problem: string };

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
	// Without it, Sous cannot fill a basket there yet, and the supermarket is only in Settings.
	openCatalog?: OpenCatalog;
	webLinks?: WebLinks;
}
