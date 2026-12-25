import { watchOnline } from './offline';

// True on the server and until the component mounts.
export function createOnline(): { readonly current: boolean } {
	let isOnline = $state(true);
	$effect(() => watchOnline({ navigator, window: globalThis }, (next) => (isOnline = next)));
	return {
		get current() {
			return isOnline;
		}
	};
}
