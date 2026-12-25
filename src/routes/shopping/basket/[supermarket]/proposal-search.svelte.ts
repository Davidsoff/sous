import { untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { MAX_PROPOSALS, type Product, type ReviewItem } from '#lib/cooklang/supermarket.ts';
import { errorMessage } from '#lib/ui/api.ts';
import { inBackground } from '#lib/ui/background.ts';

interface ProposalSearchOptions {
	items: () => ReviewItem[];
	isOnline: () => boolean;
	// The review already says why Sous cannot search.
	hasReason: () => boolean;
	isSelected: (item: ReviewItem) => boolean;
	search: (key: string, words: string) => Promise<Product[]>;
	supermarket: () => string;
}

// Gets the proposals of the new items that the review does not have, because Sous must ask the supermarket for them.
// It searches for one selected item at a time, after the review shows.
export class ProposalSearch {
	readonly #options: ProposalSearchOptions;
	// By the key of the shopping item.
	readonly #found = new SvelteMap<string, Product[]>();
	// The first failure stops the search until the user starts it again.
	#problem = $state('');
	#isRunning = $state(false);
	readonly #next = $derived.by(() => (this.#isRunning ? undefined : this.#firstWaiting()));

	constructor(options: ProposalSearchOptions) {
		this.#options = options;
		$effect(() => {
			const item = this.#next;
			if (!item) return;
			untrack(() => {
				inBackground(this.#run(item), `Couldn’t search ${options.supermarket()}`);
			});
		});
	}

	async #run({ key, name }: ReviewItem): Promise<void> {
		this.#isRunning = true;
		try {
			const products = await this.#options.search(key, name);
			this.#found.set(key, products.slice(0, MAX_PROPOSALS));
		} catch (error) {
			// After the failure, the review can have the reason itself.
			if (!this.#options.hasReason()) this.#problem = errorMessage(error);
		}
		this.#isRunning = false;
	}

	#firstWaiting(): ReviewItem | undefined {
		return this.#options.items().find((item) => this.isWaiting(item));
	}

	get problem(): string {
		return this.#problem;
	}

	proposalsOf({ key, proposals }: ReviewItem): Product[] | null {
		return proposals ?? this.#found.get(key) ?? null;
	}

	isWaiting(item: ReviewItem): boolean {
		return (
			this.#options.isOnline() &&
			!this.#options.hasReason() &&
			!this.#problem &&
			item.product === null &&
			this.proposalsOf(item) === null &&
			this.#options.isSelected(item)
		);
	}

	// Gives the first item that still waits for its proposals.
	startAgain(): ReviewItem | undefined {
		this.#problem = '';
		return this.#firstWaiting();
	}
}
