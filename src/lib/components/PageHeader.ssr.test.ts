import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader from './PageHeader.svelte';

// Pages render on the server first, and the server build of a component has its own branches.
test('renders the title, the description and the actions on the server', () => {
	const actions = createRawSnippet(() => ({ render: () => '<a href="/new">Add</a>' }));
	const { head, body } = render(PageHeader, { props: { title: 'Pantry', description: 'What you have at home', actions } });
	expect(head).toContain('<title>Pantry · Sous</title>');
	expect(body).toContain('<h1>Pantry</h1>');
	expect(body).toContain('What you have at home');
	expect(body).toMatch(/<div class="actions[^"]*" data-print-hide[^>]*><a href="\/new">Add<\/a>/v);
});
