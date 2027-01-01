import { toast } from '@ui-sdk/svelte/toast';
import type { BasketFill, BasketReview, DirectFill, ReviewedItem, ReviewItem } from '#lib/cooklang/supermarket.ts';
import { ApiError, errorMessage } from '#lib/ui/api.ts';
import { showFailure } from '#lib/ui/background.ts';
import { countProducts, damagedFillNotice, directFillProblems } from '#lib/ui/basket.ts';
import { refresh } from '#lib/ui/kit.ts';
import { didKeepFill, forgetFill, openFill, readFill, type OpenFill } from '#lib/ui/open-fill.ts';

interface FillFlowOptions {
	review: () => Pick<BasketReview, 'supermarket' | 'takesAddress'>;
	send: (items: ReviewedItem[]) => Promise<BasketFill | DirectFill>;
	// The review shows again, so the focus must go to its main button if no other control has it.
	onReview: () => Promise<void>;
}

interface FillNotice {
	title: string;
	messages: string[];
}

const storage = () => localStorage;

// One fill, from "Fill basket" until the review shows again.
export class FillFlow {
	readonly #options: FillFlowOptions;
	#fill = $state.raw<OpenFill | null>(null);
	#isSending = $state(false);
	#result = $state.raw<FillNotice | null>(null);
	#damaged = $state.raw<FillNotice | null>(null);

	constructor(options: FillFlowOptions) {
		this.#options = options;
	}

	get #supermarket() {
		return this.#options.review().supermarket;
	}

	async #showDirectFill(result: DirectFill, sent: ReviewItem[]): Promise<void> {
		if (result.problems.length === 0) {
			toast.success(`Sous put ${countProducts(result.addedCount)} in the basket at ${this.#supermarket.name}`);
		} else {
			const title = `Not every product is in the basket at ${this.#supermarket.name}`;
			this.#result = { title, messages: directFillProblems(result, sent) };
		}
		await refresh();
		await this.#options.onReview();
	}

	async #showFailure(error: unknown): Promise<void> {
		const isRefused = error instanceof ApiError && error.status >= 400 && error.status < 500;
		// With web links, Sous sends nothing itself. Without them, the fill can go on after the connection stopped.
		if (!isRefused && !this.#options.review().takesAddress) {
			this.#result = {
				title: 'Sous gave no result for this fill',
				messages: [
					errorMessage(error),
					`Some products can be in the basket at ${this.#supermarket.name}. Check the basket before you fill it again.`
				]
			};
			return;
		}
		showFailure('Couldn’t fill the basket', error);
		// The list changed, so show the new amounts.
		if (error instanceof ApiError && error.status === 409) await refresh();
	}

	async #send(reviewed: ReviewedItem[], sent: ReviewItem[]): Promise<void> {
		let result: BasketFill | DirectFill;
		try {
			result = await this.#options.send(reviewed);
		} catch (error) {
			await this.#showFailure(error);
			return;
		}
		if ('links' in result) this.#fill = openFill(result.links, reviewed);
		else await this.#showDirectFill(result, sent);
	}

	// The fill whose links the user opens now.
	get fill(): OpenFill | null {
		return this.#fill;
	}

	get isSending(): boolean {
		return this.#isSending;
	}

	// Why the last fill did not put each product in the basket.
	get result(): FillNotice | null {
		return this.#result;
	}

	get damaged(): FillNotice | null {
		return this.#damaged;
	}

	// The phone can close the page while the supermarket is open.
	restore(): void {
		const { fill, isDamaged } = readFill(storage, this.#supermarket.id);
		this.#fill = fill;
		if (isDamaged) this.#damaged = damagedFillNotice(this.#supermarket.name);
	}

	// `sent` has the selected items of `reviewed`.
	async start(reviewed: ReviewedItem[], sent: ReviewItem[]): Promise<void> {
		this.#result = null;
		this.#damaged = null;
		this.#isSending = true;
		try {
			await this.#send(reviewed, sent);
		} finally {
			this.#isSending = false;
		}
	}

	openPart(fill: OpenFill, part: number): void {
		this.#fill = { ...fill, opened: [...fill.opened, part] };
		if (didKeepFill(storage, this.#supermarket.id, this.#fill)) return;
		toast.error('This browser won’t keep this fill. Come back to this page before you close it.');
	}

	async end(): Promise<void> {
		forgetFill(storage, this.#supermarket.id);
		this.#fill = null;
		await this.#options.onReview();
	}

	async finish(): Promise<void> {
		await refresh();
		await this.end();
	}
}
