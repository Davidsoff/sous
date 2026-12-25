import { localIsoDate } from './plan';

// The server's clock may be in another time zone than the browser's, so `date` changes to the browser's date on mount.
// The app shell stays mounted, so the clock is read again when the page data changes and when the user comes back to the tab.
export function createToday(serverToday: () => string): { readonly date: string } {
	let browserToday = $state<string | null>(null);
	const read = () => {
		browserToday = localIsoDate();
	};
	$effect(() => {
		serverToday();
		read();
	});
	$effect(() => {
		document.addEventListener('visibilitychange', read);
		return () => {
			document.removeEventListener('visibilitychange', read);
		};
	});
	return {
		get date() {
			return browserToday ?? serverToday();
		}
	};
}
