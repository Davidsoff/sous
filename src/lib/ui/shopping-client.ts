import type { QuantityChange, ShoppingView } from '../cooklang/shopping-view';
import { api } from './api';

// An amount is a number or Cooklang text like "2%kg".
type Amount = number | string | null;

// The bodies of POST /api/shopping. src/lib/server/api/actions.ts checks them.
export type ShoppingChange =
	| { action: 'add-recipes'; recipes: { path: string; quantity?: Amount }[] }
	| { action: 'add-items'; items: string[] }
	| { action: 'update'; ref: string; quantity: Amount }
	| { action: 'remove'; ref: string }
	| { action: 'remove-loose-item'; key: string }
	| { action: 'check'; key: string; checked: boolean }
	| { action: 'order-arrived'; supermarket: string }
	| { action: 'put-back'; key: string }
	| { action: 'move-to-aisle'; key: string; aisle: string }
	| { action: 'clear' }
	| { action: 'remove-checked' };

export interface ShoppingClientOptions {
	onView: (view: ShoppingView) => void;
	// The view that the page shows now.
	view: () => ShoppingView;
}

async function settled(promise: Promise<unknown>): Promise<void> {
	try {
		await promise;
	} catch {
		// The caller of the task handles its failure; the next task runs all the same.
	}
}

export class ShoppingClient {
	readonly #options: ShoppingClientOptions;
	// From the ref before a change of the amount to the ref after it.
	readonly #updatedRefs = new Map<string, string>();
	#last: Promise<unknown> = Promise.resolve();
	#waiting = 0;

	constructor(options: ShoppingClientOptions) {
		this.#options = options;
	}

	// A change can wait behind an update of the same list entry, and then it still has the old ref.
	#newestRef(ref: string): string {
		const listed = new Set(this.#options.view().entries.map((entry) => entry.ref));
		let newest = ref;
		while (!listed.has(newest)) {
			const next = this.#updatedRefs.get(newest);
			if (next === undefined) return ref;
			newest = next;
		}
		return newest;
	}

	async #post(change: ShoppingChange): Promise<ShoppingView> {
		if (change.action !== 'update') return api<ShoppingView>('/api/shopping', { json: change });
		const { updatedRef, ...view } = await api<QuantityChange>('/api/shopping', { json: change });
		this.#updatedRefs.set(change.ref, updatedRef);
		// The newest ref leads nowhere, so #newestRef() always ends.
		this.#updatedRefs.delete(updatedRef);
		return view;
	}

	get busy(): boolean {
		return this.#waiting > 0;
	}

	run<T>(task: () => Promise<T>): Promise<T> {
		const previous = this.#last;
		this.#waiting++;
		const result = (async () => {
			try {
				await previous;
				return await task();
			} finally {
				this.#waiting--;
			}
		})();
		this.#last = settled(result);
		return result;
	}

	send(change: ShoppingChange): Promise<ShoppingView> {
		return this.run(async () => {
			const view = await this.#post('ref' in change ? { ...change, ref: this.#newestRef(change.ref) } : change);
			this.#options.onView(view);
			return view;
		});
	}
}
