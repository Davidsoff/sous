import type { BasketLink, Product } from '../../cooklang/supermarket';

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
	// False until Sous can fill a basket there. The supermarket is then only in Settings.
	hasReview: boolean;
	webLinks?: WebLinks;
}
