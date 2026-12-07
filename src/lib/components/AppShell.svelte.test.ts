import { render, screen, within } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import type { SyncState } from '#lib/ui/shell.ts';
import AppShell from './AppShell.svelte';

const user = { name: 'Ada Lovelace', email: 'ada@example.com' };
const clean: SyncState = { remote: true, lastError: null, pendingChanges: 0, syncing: false };
const children = createRawSnippet(() => ({ render: () => '<p>Page content</p>' }));

function renderShell({ pathname = '/', sync = clean }: { pathname?: string; sync?: SyncState } = {}) {
	return render(AppShell, { pathname, user, sync, children });
}

function navLinks() {
	return within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
}

describe('AppShell', () => {
	it('links every section from the main navigation', () => {
		renderShell();
		expect(navLinks().map((link) => [link.textContent.trim(), link.getAttribute('href')])).toEqual([
			['Recipes', '/'],
			['Plan', '/plan'],
			['Shopping', '/shopping'],
			['Pantry', '/pantry'],
			['Import', '/import'],
			['Settings', '/settings']
		]);
	});

	it('marks only the current page', () => {
		renderShell({ pathname: '/shopping' });
		expect(screen.getByRole('link', { name: 'Shopping' }).getAttribute('aria-current')).toBe('page');
		for (const link of navLinks()) {
			if (link.textContent.trim() === 'Shopping') continue;
			expect(link.hasAttribute('aria-current'), link.textContent).toBe(false);
		}
	});

	it('marks the section of a page below it, and follows navigation', async () => {
		const view = renderShell({ pathname: '/recipes/Pasta' });
		expect(screen.getByRole('link', { name: 'Recipes' }).getAttribute('aria-current')).toBe('true');
		await view.rerender({ pathname: '/plan' });
		expect(screen.getByRole('link', { name: 'Recipes' }).hasAttribute('aria-current')).toBe(false);
		expect(screen.getByRole('link', { name: 'Plan' }).getAttribute('aria-current')).toBe('page');
	});

	it('offers a new recipe and shows who is signed in', () => {
		renderShell();
		expect(screen.getByRole('link', { name: 'New recipe' }).getAttribute('href')).toBe('/new');
		expect(screen.getByText('Ada Lovelace')).toBeTruthy();
		expect(screen.getByText('AL').getAttribute('aria-hidden')).toBe('true');
		expect(screen.getByText('Ada Lovelace').parentElement?.getAttribute('title')).toBe('ada@example.com');
	});

	it('links the logo home, named by its wordmark', () => {
		renderShell({ pathname: '/plan' });
		const home = screen.getByRole('link', { name: 'Sous' });
		expect(home.getAttribute('href')).toBe('/');
		expect(home.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
	});

	it('lets keyboard users skip to the page content', () => {
		renderShell();
		const skip = screen.getByRole('link', { name: 'Skip to content' });
		expect(skip.getAttribute('href')).toBe('#main');
		const main = screen.getByRole('main');
		expect(main.id).toBe('main');
		expect(main.getAttribute('tabindex')).toBe('-1');
		expect(within(main).getByText('Page content')).toBeTruthy();
	});

	it('leaves the app chrome out of print', () => {
		renderShell();
		expect(Object.hasOwn(screen.getByRole('banner').dataset, 'printHide')).toBe(true);
		expect(Object.hasOwn(screen.getByRole('link', { name: 'Skip to content' }).dataset, 'printHide')).toBe(true);
		expect(Object.hasOwn(screen.getByRole('main').dataset, 'printHide')).toBe(false);
	});

	it('shows pending changes and sync errors, linking to settings', async () => {
		const view = renderShell({ sync: { ...clean, pendingChanges: 2 } });
		const pending = screen.getByRole('link', { name: '2 changes pending' });
		expect(pending.getAttribute('href')).toBe('/settings');
		expect(pending.getAttribute('title')).toBe('Your latest edits will be committed and pushed shortly.');
		expect(pending.dataset['tone']).toBe('pending');

		await view.rerender({ sync: { ...clean, lastError: 'Push rejected by the remote' } });
		const failed = screen.getByRole('link', { name: 'Sync failed' });
		expect(failed.getAttribute('title')).toBe('Push rejected by the remote');
		expect(failed.dataset['tone']).toBe('error');
		expect(screen.queryByRole('link', { name: '2 changes pending' })).toBeNull();
	});

	it('says synced with a remote, and nothing without one', async () => {
		const view = renderShell();
		expect(screen.getByRole('link', { name: 'Synced' }).getAttribute('title')).toBeNull();
		await view.rerender({ sync: { ...clean, remote: false } });
		expect(screen.queryByRole('link', { name: 'Synced' })).toBeNull();
		expect(screen.getAllByRole('link').map((link) => link.textContent.trim())).not.toContain('Synced');
	});

	it('leaves out the header and navigation in cook mode, keeping the page', async () => {
		const view = renderShell({ pathname: '/cook/Pasta' });
		expect(screen.queryByRole('banner')).toBeNull();
		expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
		expect(screen.queryByRole('link', { name: 'Skip to content' })).toBeNull();
		expect(Object.hasOwn(screen.getByRole('main').dataset, 'bare')).toBe(true);
		expect(within(screen.getByRole('main')).getByText('Page content')).toBeTruthy();

		await view.rerender({ pathname: '/recipes/Pasta' });
		expect(screen.getByRole('banner')).toBeTruthy();
		expect(Object.hasOwn(screen.getByRole('main').dataset, 'bare')).toBe(false);
	});
});
