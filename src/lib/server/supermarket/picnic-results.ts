import { normalizeName } from '../../cooklang/aisle';
import type { Product } from '../../cooklang/supermarket';

const MAX_AGE_MS = 24 * 60 * 60_000;

interface SearchResult {
	products: Product[];
	expires: number;
}

// The results of the searches of the last day, in memory only.
export class PicnicResults {
	readonly #searches = new Map<string, SearchResult>();

	#current(): Map<string, SearchResult> {
		for (const [words, { expires }] of this.#searches) {
			if (Date.now() >= expires) this.#searches.delete(words);
		}
		return this.#searches;
	}

	// Null when Sous has no result for these words.
	get(words: string): Product[] | null {
		return this.#current().get(normalizeName(words))?.products ?? null;
	}

	keep(words: string, products: Product[]): Product[] {
		this.#searches.set(normalizeName(words), { products, expires: Date.now() + MAX_AGE_MS });
		return products;
	}

	find(id: string): Product | undefined {
		return this.#current()
			.values()
			.flatMap(({ products }) => products)
			.find((product) => product.id === id);
	}
}
