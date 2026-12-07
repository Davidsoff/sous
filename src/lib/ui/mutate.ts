import { toast } from '@ui-sdk/svelte/toast';
import { errorMessage } from './api';
import { refresh } from './kit';

type SuccessToast = NonNullable<Parameters<typeof toast.success>[1]>;

export interface MutateOptions<T> {
	failure: string;
	success?: string | ((result: T) => string);
	successToast?: SuccessToast;
	after?: (result: T) => unknown;
}

export async function mutate<T>(request: () => Promise<T>, options: MutateOptions<T>): Promise<boolean> {
	let result: T;
	try {
		result = await request();
	} catch (error) {
		toast.error(options.failure, { description: errorMessage(error) });
		return false;
	}
	const success = typeof options.success === 'function' ? options.success(result) : options.success;
	if (success) toast.success(success, options.successToast);
	await (options.after ?? refresh)(result);
	return true;
}
