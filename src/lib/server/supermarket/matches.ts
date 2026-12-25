import { ingredientNames, parseAisle } from '../../cooklang/aisle';
import { findProductMatch, parseProductMatches, serializeProductMatch } from '../../cooklang/product-matches';
import type { Product, SupermarketId } from '../../cooklang/supermarket';
import { firstLine } from '../errors';
import type { Author } from '../git';
import { AISLE_FILE, PRODUCT_MATCHES_FILE } from '../paths';
import { StoreError, type RecipeStore } from '../store';

// Sous never writes over a file that it cannot read.
function readable<T>(read: () => T): T {
	try {
		return read();
	} catch (error) {
		throw new StoreError(`${PRODUCT_MATCHES_FILE} cannot be read: ${firstLine(error)}. Fix the file in git first.`, 409);
	}
}

// Finds the product match of an ingredient under its common name first, and then under each synonym.
export async function productFinder(store: RecipeStore, supermarket: SupermarketId): Promise<(commonName: string) => Product | null> {
	const [matchesText, aisleText] = await Promise.all([store.readData(PRODUCT_MATCHES_FILE), store.readData(AISLE_FILE)]);
	const matches = readable(() => parseProductMatches(matchesText, supermarket));
	const aisles = parseAisle(aisleText);
	return (commonName) => findProductMatch(matches, ingredientNames(aisles, commonName));
}

export async function saveMatch(
	store: RecipeStore,
	author: Author,
	supermarket: SupermarketId,
	commonName: string,
	product: Product,
	message: string
): Promise<void> {
	await store.update(author, async (tx) => {
		const current = await tx.read(PRODUCT_MATCHES_FILE);
		await tx.write(
			PRODUCT_MATCHES_FILE,
			readable(() => serializeProductMatch(current, supermarket, commonName, product)),
			message
		);
	});
}
