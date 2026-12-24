import { onMount } from 'svelte';
import { localIsoDate } from './plan';

// The server's clock may be in another time zone than the browser's, so `date` changes to the browser's date on mount.
export function createToday(serverToday: () => string): { readonly date: string } {
	let browserToday = $state<string | null>(null);
	onMount(() => {
		browserToday = localIsoDate();
	});
	return {
		get date() {
			return browserToday ?? serverToday();
		}
	};
}
