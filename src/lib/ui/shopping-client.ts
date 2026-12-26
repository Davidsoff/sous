import type { ShoppingView } from '../cooklang/shopping-view';
import { api } from './api';

// An amount is a number or Cooklang text like "2%kg".
type Amount = number | string | null;

// The bodies of POST /api/shopping. src/lib/server/api/actions.ts checks them.
export type ShoppingChange =
	| { action: 'add-recipes'; recipes: { path: string; quantity?: Amount }[] }
	| { action: 'add-items'; items: string[] }
	| { action: 'update'; index: number; quantity: Amount }
	| { action: 'remove'; index: number }
	| { action: 'remove-loose-item'; key: string }
	| { action: 'check'; key: string; checked: boolean }
	| { action: 'order-arrived'; supermarket: string }
	| { action: 'put-back'; key: string }
	| { action: 'move-to-aisle'; key: string; aisle: string }
	| { action: 'clear' }
	| { action: 'remove-checked' };

export interface ShoppingClientOptions {
	onView: (view: ShoppingView) => void;
}

async function settled(promise: Promise<unknown>): Promise<void> {
	try {
		await promise;
	} catch {
		// The caller of the task handles its failure; the next task runs all the same.
	}
}

export class ShoppingClient {
	readonly #onView: ShoppingClientOptions['onView'];
	#last: Promise<unknown> = Promise.resolve();
	#waiting = 0;

	constructor(options: ShoppingClientOptions) {
		this.#onView = options.onView;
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
			const view = await api<ShoppingView>('/api/shopping', { json: change });
			this.#onView(view);
			return view;
		});
	}
}
