import { toast } from '@ui-sdk/svelte/toast';
import { showFailure } from './background';
import { ApiError } from './api';
import { refresh } from './kit';

type SuccessToast = NonNullable<Parameters<typeof toast.success>[1]>;

// These statuses mean that the page shows old data. The page loads it again, and the caller still gets the error.
export async function refreshOnStatus<T>(statuses: number[], request: () => Promise<T>, reload = refresh): Promise<T> {
	try {
		return await request();
	} catch (error) {
		if (error instanceof ApiError && statuses.includes(error.status)) await reload();
		throw error;
	}
}

export interface MutateOptions<T> {
	failure: string;
	success?: string | ((result: T) => string) | undefined;
	successToast?: SuccessToast;
	after?: (result: T) => unknown;
}

export async function mutate<T>(request: () => Promise<T>, options: MutateOptions<T>): Promise<boolean> {
	let result: T;
	try {
		result = await request();
	} catch (error) {
		showFailure(options.failure, error);
		return false;
	}
	const success = typeof options.success === 'function' ? options.success(result) : options.success;
	if (success) toast.success(success, options.successToast);
	await (options.after ?? refresh)(result);
	return true;
}
