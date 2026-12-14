import type { ShoppingView } from '../cooklang/shopping-view';
import { api } from './api';

export type ShoppingChange = { action: string } & Record<string, unknown>;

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
