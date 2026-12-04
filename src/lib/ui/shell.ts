import type { IconName } from '../components/Icon.svelte';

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

function within(pathname: string, base: string): boolean {
	return pathname === base || pathname.startsWith(`${base}/`);
}

// `page` on the link to the page you're on, `true` on the section the page belongs to.
export function navCurrent(item: NavItem, pathname: string): 'page' | 'true' | undefined {
	if (pathname === item.href) return 'page';
	return [item.href, ...(item.sections ?? [])].some((base) => within(pathname, base)) ? 'true' : undefined;
}

export function initials(name: string): string {
	const words = name.trim().split(/\s+/).filter(Boolean);
	if (words.length === 0) return '?';
	const first = words[0][0];
	const last = words.length > 1 ? words[words.length - 1][0] : '';
	return (first + last).toUpperCase();
}

export interface SyncState {
	remote: boolean;
	lastError: string | null;
	pendingChanges: number;
	syncing: boolean;
}

export type SyncTone = 'error' | 'busy' | 'pending' | 'done';

export interface SyncIndicator {
	tone: SyncTone;
	text: string;
	detail: string | null;
}

// What the header says about committing and syncing; null when there's nothing worth saying.
export function syncIndicator(sync: SyncState): SyncIndicator | null {
	if (sync.lastError) return { tone: 'error', text: 'Sync failed', detail: sync.lastError };
	if (sync.syncing) return { tone: 'busy', text: 'Syncing…', detail: null };
	if (sync.pendingChanges > 0) {
		const count = sync.pendingChanges;
		return {
			tone: 'pending',
			text: `${count} ${count === 1 ? 'change' : 'changes'} pending`,
			detail: sync.remote ? 'Your latest edits will be committed and pushed shortly.' : 'Your latest edits will be committed shortly.'
		};
	}
	if (sync.remote) return { tone: 'done', text: 'Synced', detail: null };
	return null;
}
