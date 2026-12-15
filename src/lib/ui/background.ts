import { toast } from '@ui-sdk/svelte/toast';
import { errorMessage } from './api';

export function showFailure(title: string, error: unknown): void {
	toast.error(title, { description: errorMessage(error) });
}

// Starts a task from a handler that cannot wait for it. A failure shows as an error toast with the title.
export function inBackground(task: Promise<unknown> | undefined, failure: string): void {
	if (!task) return;
	void task.catch((error: unknown) => {
		showFailure(failure, error);
	});
}
