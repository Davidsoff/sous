import type { CatalogResult, ProductToFill, ProductSources, SupermarketAdapter } from './adapter';
import { PicnicError } from './picnic-client';

function openCatalog({ picnic }: ProductSources): Promise<CatalogResult> {
	const { results } = picnic;
	return Promise.resolve({
		catalog: {
			isComplete: false,
			known: (words) => results.get(words),
			async search(words) {
				const known = results.get(words);
				// A different user can send the same search while this one waits for its turn.
				return known ?? picnic.request(async (client) => results.get(words) ?? results.keep(words, await client.search(words.trim())));
			},
			find: (id) => Promise.resolve(results.find(id))
		},
		problem: picnic.connectionProblem(),
		blockedUntil: picnic.status().blockedUntil
	});
}

async function add({ picnic }: ProductSources, { productId, packCount }: ProductToFill): Promise<string | null> {
	try {
		await picnic.request((client) => client.addToBasket(productId, packCount));
		return null;
	} catch (error) {
		if (error instanceof PicnicError && (error.reason === 'product-refused' || error.reason === 'not-in-basket')) return error.message;
		throw error;
	}
}

export const picnic: SupermarketAdapter = {
	name: 'Picnic',
	openCatalog,
	directBasket: { inTurn: ({ picnic: connection }, fill) => connection.fills.run(fill), add }
};
