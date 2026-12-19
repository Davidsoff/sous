import { render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { expect, it, vi } from 'vitest';
import favicon from '#lib/assets/favicon.svg';
import Layout from './+layout.svelte';
import type { LayoutProps } from './$types';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/shopping') } }));

it('puts the page in the app shell with the signed-in user, the sync state and the icon', () => {
	const children = createRawSnippet(() => ({ render: () => '<p>Page content</p>' }));
	const data = {
		user: { name: 'Ada Lovelace', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: true, lastSync: null, lastError: 'Push failed', pendingChanges: 0, syncing: false }
	};
	render(Layout, { data, params: {}, children } as unknown as LayoutProps);

	expect(screen.getByRole('main').textContent).toContain('Page content');
	expect(screen.getByRole('link', { name: 'Shopping' }).getAttribute('aria-current')).toBe('page');
	expect(screen.getByText('Ada Lovelace')).toBeTruthy();
	expect(screen.getByTitle('Push failed').getAttribute('href')).toBe('/settings');
	expect(document.head.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe(favicon);
});
