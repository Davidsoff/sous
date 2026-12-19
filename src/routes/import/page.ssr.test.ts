import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Page from './+page.svelte';
import type { PageProps } from './$types';
import { pageData } from './fixtures';

const html = (data: PageProps['data']) => render(Page, { props: { data, params: {}, form: undefined } as unknown as PageProps }).body;

const field = (data: PageProps['data']) => /<input[^>]*type="url"[^>]*>/v.exec(html(data))?.[0];

test('the server-rendered web address field holds the shared address, and is empty without one', () => {
	expect(field(pageData({ sharedUrl: 'https://recipes.example/pie' }))).toContain('value="https://recipes.example/pie"');
	const empty = field(pageData());
	expect(empty).toBeTruthy();
	expect(empty).not.toContain('value="http');
});
