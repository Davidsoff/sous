import { toast } from '@ui-sdk/svelte/toast';
import { errorMessage } from './api';

// Starts a task from a handler that cannot wait for it. A failure shows as an error toast.
export function inBackground(task: Promise<unknown>): void {
	void task.catch((error: unknown) => {
		toast.error('Unexpected error', { description: errorMessage(error) });
	});
}
