import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Page from './+page.svelte';
import type { PageProps } from './$types';
import { pageData } from './fixtures';

const html = (data: PageProps['data']) => render(Page, { props: { data, params: {}, form: undefined } as unknown as PageProps }).body;

test('a shared address is in the server-rendered web address field', () => {
	const input = /<input[^>]*type="url"[^>]*>/v.exec(html(pageData({ sharedUrl: 'https://recipes.example/pie' })))?.[0];
	expect(input).toContain('value="https://recipes.example/pie"');
});

test('without a shared address the field starts empty', () => {
	const input = /<input[^>]*type="url"[^>]*>/v.exec(html(pageData()))?.[0];
	expect(input).toBeTruthy();
	expect(input).not.toContain('value="http');
});
