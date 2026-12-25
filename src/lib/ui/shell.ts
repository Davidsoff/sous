import type { IconName } from '../components/icon-paths';

export interface NavItem {
	href: string;
	label: string;
	icon: IconName;
	// Other paths that belong to this section, like a recipe page under Recipes.
	sections?: string[];
}

export const NAV_ITEMS: readonly NavItem[] = [
	{ href: '/', label: 'Recipes', icon: 'recipes', sections: ['/recipes', '/new', '/edit', '/cook', '/history'] },
	{ href: '/plan', label: 'Plan', icon: 'plan' },
	{ href: '/shopping', label: 'Shopping', icon: 'shopping' },
	{ href: '/pantry', label: 'Pantry', icon: 'pantry' },
	{ href: '/import', label: 'Import', icon: 'import' },
	{ href: '/settings', label: 'Settings', icon: 'settings' }
];

export function isWithin(pathname: string, base: string): boolean {
	return pathname === base || pathname.startsWith(`${base}/`);
}

// `page` on the link to the page you're on, `true` on the section the page belongs to.
export function navCurrent(item: NavItem, pathname: string): 'page' | 'true' | undefined {
	if (pathname === item.href) return 'page';
	return isWithin(pathname, item.href) || item.sections?.some((base) => isWithin(pathname, base)) ? 'true' : undefined;
}

export function initials(name: string): string {
	const [first, ...rest] = name.match(/\S+/gv) ?? [];
	return first === undefined ? '?' : (first.charAt(0) + (rest.at(-1)?.charAt(0) ?? '')).toUpperCase();
}

export interface SyncState {
	remote: boolean;
	lastError: string | null;
	pendingChanges: number;
	syncing: boolean;
}

export type SyncTone = 'offline' | 'error' | 'busy' | 'pending' | 'done';

export interface SyncIndicator {
	tone: SyncTone;
	text: string;
	detail: string | null;
}

// What happens next to a pending change: with a remote, Sous pushes it; without one, Sous commits it.
export function pendingStep(hasRemote: boolean): 'pushed' | 'committed' {
	return hasRemote ? 'pushed' : 'committed';
}

// What the header says about committing and syncing; null when there's nothing worth saying.
export function syncIndicator(sync: SyncState, online = true): SyncIndicator | null {
	if (!online) return { tone: 'offline', text: 'Offline', detail: 'Changes can’t be saved until you’re back online.' };
	if (sync.lastError) return { tone: 'error', text: 'Sync failed', detail: sync.lastError };
	if (sync.syncing) return { tone: 'busy', text: 'Syncing…', detail: null };
	if (sync.pendingChanges > 0) {
		const count = sync.pendingChanges;
		return {
			tone: 'pending',
			text: `${String(count)} ${count === 1 ? 'change' : 'changes'} pending`,
			detail: `Your latest edits will be ${pendingStep(sync.remote)} shortly.`
		};
	}
	return sync.remote ? { tone: 'done', text: 'Synced', detail: null } : null;
}

// Cook mode fills the screen; the page carries its own way back.
export function isChromeHidden(pathname: string): boolean {
	return isWithin(pathname, '/cook');
}

export const SYNC_POLL_BUSY_MS = 5000;
export const SYNC_POLL_IDLE_MS = 60_000;

function syncPollDelay(sync: SyncState): number {
	return sync.syncing || sync.pendingChanges > 0 ? SYNC_POLL_BUSY_MS : SYNC_POLL_IDLE_MS;
}

export interface SyncWatchEnvironment {
	document: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
	window: Pick<Window, 'addEventListener' | 'removeEventListener'>;
	load: () => Promise<SyncState>;
	setTimeout: (run: () => void, ms: number) => unknown;
	clearTimeout: (handle: unknown) => void;
}

// Polls the sync status while the tab is visible, sooner while changes wait, and right away
// when the tab comes back. One timer and one request at a time; returns a stop function.
export function watchSync(env: SyncWatchEnvironment, initial: SyncState, onChange: (sync: SyncState) => void): () => void {
	let last = initial;
	let timer: unknown = null;
	let loading = false;
	let isStopped = false;

	function clear() {
		env.clearTimeout(timer);
		timer = null;
	}

	// Every caller runs after clear(), so no timer is pending here.
	function schedule() {
		if (isStopped || env.document.visibilityState !== 'visible') return;
		timer = env.setTimeout(check, syncPollDelay(last));
	}

	function publish(next: SyncState) {
		last = next;
		if (!isStopped) onChange(next);
	}

	async function poll() {
		try {
			publish(await env.load());
		} catch {
			// A failed status check keeps the last known state; the next poll tries again.
		}
		loading = false;
		try {
			schedule();
		} catch (error) {
			console.error('Sous could not schedule the next sync status check:', error);
		}
	}

	function check() {
		if (isStopped || loading) return;
		clear();
		loading = true;
		// eslint-disable-next-line @typescript-eslint/no-floating-promises -- poll() catches a failed check and logs a failed schedule
		void poll();
	}

	function wake() {
		if (env.document.visibilityState === 'visible') check();
		else clear();
	}

	env.document.addEventListener('visibilitychange', wake);
	env.window.addEventListener('focus', wake);
	schedule();
	return () => {
		isStopped = true;
		clear();
		env.document.removeEventListener('visibilitychange', wake);
		env.window.removeEventListener('focus', wake);
	};
}

export { isChromeHidden as hidesChrome };
