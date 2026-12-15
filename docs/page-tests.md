# How to test a page

This file tells you how to write the component tests and the agent tests of a page or a component.

`src/test/setup.ts` runs before every `*.svelte.test.ts`. It does these things:

- It stubs what jsdom lacks for ui-sdk popups, `URL.createObjectURL` and `matchMedia`.
- It turns on `__UI_SDK_STRICT__`. Development warnings then fail the test.
- It unmounts after each test.

Do not add stubs in test files. Ask for a change to the setup file instead.

- Put `page.svelte.test.ts` (wiring) and `page.agent.svelte.test.ts` (one `createAgent` per file) next to the `+page.svelte` of the route. Put `Thing.svelte.test.ts` next to a component.
- Render a page with all its props, or the type check fails. Use `render(Page, { data, params, form: undefined } as unknown as PageProps)` with `PageProps` from `./$types` (see `src/routes/recipes/[...path]/page.svelte.test.ts`).
- Mock navigation and the network, never the server. Mock `#lib/ui/kit.ts` (the mock also covers relative imports of it), and mock `fetch` with `vi.stubGlobal`.
- If a page reads `$app/state`, mock `$app/state` too: `vi.mock('$app/state', () => ({ page }))`, as `src/routes/error.svelte.test.ts` does.
- `src/test/setup.ts` keeps one overlay host attached for the whole run (`overlays.attachHost()`). The reason: the toaster checks for a host about one second after the first toast, and that check can occur between tests. Do not detach the host in a test.
- Toasts need the host. (`ConfirmDialog` renders in place and does not need it.) Render `OverlayHost` from `@ui-sdk/svelte/overlays` beside the page with `render(OverlayHost)`. Then `await screen.findByText('Saved')`. Call `toast.dismiss()` in `afterEach`, because the toaster continues to exist after the test.
- jsdom cannot follow links. For this reason, `src/lib/components/AppShell.agent.svelte.test.ts` records the clicked `href` with a document click listener.

This is the agent test skeleton:

```ts
import { render } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { afterEach, expect, test, vi } from 'vitest';
import Page from './+page.svelte';
import type { PageProps } from './$types';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => vi.unstubAllGlobals());

const agent = createAgent({ allow: () => true });

test('an agent can add a recipe to the shopping list', async () => {
	const fetch = vi.fn(async () => Response.json(view));
	vi.stubGlobal('fetch', fetch);
	render(Page, { data, params: {}, form: undefined } as unknown as PageProps);

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Search recipes', 'Add to list']) expect(labels).toContain(label);

	const result = await agent.act({ steps: [{ ref: 'Add to list', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(fetch).toHaveBeenCalledWith('/api/shopping', expect.objectContaining({ method: 'POST' }));
	expect(kit.refresh).toHaveBeenCalled();
});
```
