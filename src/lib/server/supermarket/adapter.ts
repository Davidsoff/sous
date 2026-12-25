// All that the other files of this module know about one supermarket.
export interface SupermarketAdapter {
	name: string;
	// False until Sous can fill a basket there. The supermarket is then only in Settings.
	hasReview: boolean;
}
