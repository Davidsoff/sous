import { ingredientNames, parseAisle } from '../../cooklang/aisle';
import {
	addNeverHere,
	findProductMatch,
	isNeverHere,
	parseProductMatches,
	removeNeverHere,
	serializeProductMatch,
	type ProductMatch
} from '../../cooklang/product-matches';
import type { SupermarketId } from '../../cooklang/supermarket';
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

export type MatchFinder = (commonName: string) => { names: string[]; match: ProductMatch | null; neverHere: boolean };

// Finds the product match of an ingredient under its common name first, and then under each synonym. A mark counts under each name.
export async function matchFinder(store: RecipeStore, supermarket: SupermarketId): Promise<MatchFinder> {
	const [matchesText, aisleText] = await Promise.all([store.readData(PRODUCT_MATCHES_FILE), store.readData(AISLE_FILE)]);
	const matches = readable(() => parseProductMatches(matchesText, supermarket));
	const aisles = parseAisle(aisleText);
	return (commonName) => {
		const names = ingredientNames(aisles, commonName);
		return { names, match: findProductMatch(matches, names), neverHere: isNeverHere(matches, names) };
	};
}

export async function saveMatch(
	store: RecipeStore,
	author: Author,
	supermarket: SupermarketId,
	commonName: string,
	match: ProductMatch,
	message: string
): Promise<void> {
	await store.update(author, async (tx) => {
		const current = await tx.read(PRODUCT_MATCHES_FILE);
		await tx.write(
			PRODUCT_MATCHES_FILE,
			readable(() => serializeProductMatch(current, supermarket, commonName, match)),
			message
		);
	});
}

export async function saveNeverHere(
	store: RecipeStore,
	author: Author,
	supermarket: SupermarketId,
	commonName: string,
	isMarked: boolean,
	message: string
): Promise<void> {
	await store.update(author, async (tx) => {
		const current = await tx.read(PRODUCT_MATCHES_FILE);
		const names = ingredientNames(parseAisle(await tx.read(AISLE_FILE)), commonName);
		await tx.write(
			PRODUCT_MATCHES_FILE,
			readable(() => (isMarked ? addNeverHere(current, supermarket, commonName) : removeNeverHere(current, supermarket, names))),
			message
		);
	});
}
