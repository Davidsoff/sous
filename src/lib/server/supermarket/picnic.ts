import type { CatalogResult, ProductSources, SupermarketAdapter } from './adapter';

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

export const picnic: SupermarketAdapter = { name: 'Picnic', openCatalog };
