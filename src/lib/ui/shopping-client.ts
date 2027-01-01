import type { QuantityChange, ShoppingItem, ShoppingView } from '../cooklang/shopping-view';
import { api, ApiError } from './api';
import { refresh } from './kit';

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

type CheckOff = Pick<Extract<ShoppingChange, { action: 'check' }>, 'key' | 'checked'>;

export interface ShoppingClientOptions {
	// The view of the last page load.
	loaded: () => ShoppingView;
	// Gets the view that the page must show after each change of it, but not after a page load.
	onChange: (view: ShoppingView) => void;
	// The page load after a failed change failed too.
	onRefreshError: (error: unknown) => void;
}

async function settled(promise: Promise<void>): Promise<void> {
	try {
		await promise;
	} catch {
		// The caller of the task handles its failure; the next task runs all the same.
	}
}

// A list entry that is gone means that the page shows an old list.
function isOldList(change: ShoppingChange, error: unknown): boolean {
	return 'ref' in change && error instanceof ApiError && error.status === 404;
}

export class ShoppingClient {
	readonly #options: ShoppingClientOptions;
	// From the ref before a change of the amount to the ref after it.
	readonly #updatedRefs = new Map<string, string>();
	// The last tap on each shopping item, until the answer to that tap arrives. By the key of the item.
	readonly #checkOffs = new Map<string, CheckOff>();
	// The last answer, and the view of the page load that it is newer than.
	#answer: { view: ShoppingView; loaded: ShoppingView } | null = null;
	#last = Promise.resolve();
	#waiting = 0;

	constructor(options: ShoppingClientOptions) {
		this.#options = options;
	}

	#newestView(): ShoppingView {
		const loaded = this.#options.loaded();
		return this.#answer?.loaded === loaded ? this.#answer.view : loaded;
	}

	// A change can wait behind an update of the same list entry, and then it still has the old ref.
	#newestRef(ref: string): string {
		const listed = new Set(this.#newestView().entries.map((entry) => entry.ref));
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

	async #request(change: ShoppingChange): Promise<void> {
		const view = await this.#post('ref' in change ? { ...change, ref: this.#newestRef(change.ref) } : change);
		this.#answer = { view, loaded: this.#options.loaded() };
	}

	#run(task: () => Promise<void>): Promise<void> {
		const previous = this.#last;
		this.#waiting++;
		const result = (async () => {
			try {
				await previous;
				await task();
			} finally {
				this.#waiting--;
			}
		})();
		this.#last = settled(result);
		return result;
	}

	#start(checkOff: CheckOff): void {
		this.#checkOffs.set(checkOff.key, checkOff);
		this.#options.onChange(this.view);
	}

	// The answer to an earlier tap does not end a later one.
	#end(checkOff: CheckOff): void {
		if (this.#checkOffs.get(checkOff.key) === checkOff) this.#checkOffs.delete(checkOff.key);
	}

	// The page shows a check-off at once, and every other change after its answer.
	get view(): ShoppingView {
		const view = this.#newestView();
		const show = (item: ShoppingItem) => ({ ...item, checked: this.#checkOffs.get(item.key)?.checked ?? item.checked });
		return {
			...view,
			aisles: view.aisles.map((aisle) => ({ ...aisle, items: aisle.items.map((item) => show(item)) })),
			atHome: view.atHome.map((item) => show(item)),
			inBasket: view.inBasket.map((item) => show(item))
		};
	}

	get busy(): boolean {
		return this.#waiting > 0;
	}

	refresh(): Promise<void> {
		return this.#run(refresh);
	}

	async send(change: ShoppingChange): Promise<void> {
		// A copy, so that each tap is a different object.
		const checkOff = change.action === 'check' ? { ...change } : null;
		if (checkOff) this.#start(checkOff);
		try {
			await this.#run(async () => {
				try {
					await this.#request(change);
				} finally {
					if (checkOff) this.#end(checkOff);
					this.#options.onChange(this.view);
				}
			});
		} catch (error) {
			if (checkOff || isOldList(change, error)) void this.refresh().catch(this.#options.onRefreshError);
			throw error;
		}
	}
}
