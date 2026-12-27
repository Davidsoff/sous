# How to test a page

This file tells you how to write the component tests and the agent tests of a page or a component. It also tells you how to [check a page in a real browser](#check-a-page-in-a-real-browser) and how to find redundant tests.

`src/test/setup.ts` runs before every `*.svelte.test.ts`. It does these things:

- It stubs what jsdom lacks for ui-sdk popups, `URL.createObjectURL` and `matchMedia`.
- It turns on `__UI_SDK_STRICT__`. Development warnings then fail the test.
- It makes the text queries (`getByText`, `findByText` and the others) skip the ui-sdk announcer region. About 100 ms after a field error or a toast shows, ui-sdk copies its text into this hidden region. Without the setting, a query on a slow machine finds the text twice and fails.
- It unmounts after each test.

Do not add stubs in test files. Ask for a change to the setup file instead.

- Give each page and each component an agent test. Put `page.agent.svelte.test.ts` (one `createAgent` per file) next to the `+page.svelte` of the route, and `Thing.agent.svelte.test.ts` next to a component. A layout gets `layout.agent.svelte.test.ts`, and the error page gets `error.agent.svelte.test.ts`.
- A component that shows no control and no text, for example `Icon`, gets no agent test. The agent snapshot of it is always empty. Give it a component test, and add it with the reason to `exceptions` in `scripts/check-agent-tests.mjs`.
- `npm run lint:agent-tests` fails if a page or a component has no agent test. It also fails if an exception is no longer necessary.
- Add a wiring test (`page.svelte.test.ts`) or a component test (`Thing.svelte.test.ts`) only where it covers code that the agent test does not. An example is an error state that the agent cannot reach. Put the checks of the same state in one test.
- Render a page with all its props, or the type check fails. Use `render(Page, { data, params, form: undefined } as unknown as PageProps)` with `PageProps` from `./$types` (see `src/routes/recipes/[...path]/page.svelte.test.ts`).
- For the data of the root layout load, use `layoutData(overrides?)` from `src/routes/test-layout-data.ts`. For the shopping view, use `shoppingItem()` and `shoppingUse()` from `src/test/fixtures/shopping-item.ts`.
- Mock navigation and the network, never the server. Mock `#lib/ui/kit.ts` (the mock also covers relative imports of it), and mock `fetch` with `vi.stubGlobal`.
- If a page reads `$app/state`, mock `$app/state` too: `vi.mock('$app/state', () => ({ page }))`, as `src/routes/error.agent.svelte.test.ts` does.
- `src/test/setup.ts` keeps one overlay host attached for the whole run (`overlays.attachHost()`). The reason: the toaster checks for a host about one second after the first toast, and that check can occur between tests. Do not detach the host in a test.
- Toasts need the host. (`ConfirmDialog` renders in place and does not need it.) Render `OverlayHost` from `@ui-sdk/svelte/overlays` beside the page with `render(OverlayHost)`. Then `await screen.findByText('Saved')`. Call `toast.dismiss()` in `afterEach`, because the toaster continues to exist after the test.
- jsdom cannot follow links. To check the `href` of each clicked link, call `recordFollowedLinks()` from `src/test/follow.ts` at the top level of the test file.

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

## Check a page in a real browser

jsdom has no layout and no painted colors, so no test sees a change of size, position or contrast. For a change that a user can see, run `browser:shots` and `browser:review`. Each of these two scripts and `browser:check` builds Sous, starts it on a new seed of recipes and stops it at the end. Agents in different worktrees can run them at the same time.

| Command                                                              | Result                                                                                                                                                                                                             |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run browser:shots`                                              | A screenshot of each page at 390px and 1280px, light and dark, in `reports/browser/shots/`. Look at the pages that you changed. For some pages only, use `npm run browser:shots -- <output directory> plan=/plan`. |
| `npm run browser:review`                                             | A report on overflow, keyboard focus, contrast, popups and dialogs in `reports/browser/review/report.json`. It takes about 3 minutes. Exit code 1 means that it has a finding.                                     |
| `npm run browser:check`                                              | Asserts the facts in `checks` of `scripts/browser/check.mjs`. It takes about 20 seconds. Exit code 1 means that a fact is false. The output names each false fact and its screenshot in `reports/browser/check/`.  |
| `npm run browser:findings -- <report.json> [<baseline report.json>]` | The findings of a report. With a baseline, which is the report of the base branch, it lists only the new findings.                                                                                                 |
| `npm run browser:serve -- <port> [<seed option>...]`                 | A server for your own Playwright script. It prints the process ID, the URL and the data directory. Run `npm run build` first. Stop the server with `kill <process ID>`, then remove the data directory.            |

These servers do not use the network: `scripts/browser/network.mjs` answers each request with a small product file or as a Picnic that accepts all accounts.

`browser:serve` accepts these seed options:

| Option               | Use                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `--many <number>`    | Adds this number of recipes. Use it to see a long library.                                  |
| `--subtract`         | Sets the pantry subtraction mode to `subtract`. Without it, the mode is `show`.             |
| `--today YYYY-MM-DD` | Makes the dates of the seed relative to this day. The server keeps the date of the machine. |

CI runs `browser:check` in the job `browser`. The check covers these facts, which jsdom cannot show:

- On `/new` at 1280px, the editor and a current preview are side by side.
- On `/new` at 390px, one pane shows, and the tabs change it.
- At both widths, the Remove button of a new photo holds its text.
- A recipe that the user only opened with its link opens in cook mode offline, with the changed servings.

If you correct a fault that jsdom cannot show, add a fact to `checks`. Undo the correction to make sure that the check fails. Wait for a condition, not for a fixed time.

The review also shows the links page of a fill, and the Picnic pages before and after it connects Picnic.

The review loads each page fresh, so it does not see a style that stays after a client navigation. `npm run lint:global-classes` finds that problem.

If you change the text of a control that `flows` in `scripts/browser/review.mjs` names, change it there too. The review fails if a flow does not find its control. `scripts/browser/seed.mjs` makes the recipes. Its dates are relative to today.

### Look at a page by hand

Do not write your own network stubs. Use the first of these ways that shows the state that you need:

1. If the page shows the state when it loads, run `browser:shots` with the name and the path of the page.
2. If the state needs a click or typed text, start `browser:serve` and write only the steps of the browser.

`browser:serve` loads the stubs of `scripts/browser/network.mjs` into the server, so your script needs none. For a product that the stubs do not have, add it to `products` in that file.

This example makes a screenshot of the product dialog of the basket review. Run `npm run build` first. The cloud container has Chromium. On another machine, first run `npx playwright install chromium`.

```bash
read -r pid url data < <(npm run --silent browser:serve -- 4173)
mkdir -p reports/browser/look
URL="$url" node --input-type=commonjs <<'JS'
const { chromium } = require('playwright');
(async () => {
	const browser = await chromium.launch();
	const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
	await page.goto(`${process.env.URL}/shopping/basket/albert-heijn`, { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: 'Choose product for garlic' }).click();
	await page.getByRole('dialog').waitFor();
	await page.screenshot({ path: 'reports/browser/look/product-dialog.png' });
	await browser.close();
})();
JS
kill "$pid"
rm -rf "$data"
```

The seed turns on Picnic but does not connect it. To see the pages with Picnic connected, send this request before you open the page. The stub accepts any account.

```bash
curl --fail "$url/api/settings" --header "Origin: $url" \
  --json '{"action":"connect-picnic","email":"cook@example.com","password":"secret"}'
```

## The redundancy report

A test must kill a mutant or cover a statement, branch or function that no kept test of its module does. The redundancy report (`npm run report:redundancy`) lists each test that does not as redundant, in about 2 hours. The module of a page is its route folder. The module of a component is its own files.

To make the report for a branch on GitHub, start the Redundancy report workflow by hand. Choose the branch in "Use workflow from". That run does not stop when an agent session stops.

To make the report for some modules only, name one file or folder of each module, for example `npm run report:redundancy -- src/lib/server/errors.ts src/lib/components`. A folder names each module that has a file in it. The run takes minutes, not 2 hours. It writes the report to `reports/redundancy/report.txt` and the raw reports to `reports/redundancy/scoped/`.

The report always keeps the agent tests, because they check the agent labels and coverage cannot see them. It also keeps the server-render tests (`*.ssr.test.ts`), because coverage measures only the client build of a Svelte file. Write a server-render test only for markup that must be in the server HTML.

To check the client tests of one area in about one minute, do these steps:

1. Run the coverage of each test of the area.
2. Run the report on the coverage file.

```bash
npx vitest run --config vitest.per-test-coverage.config.ts --project client \
  --coverage.include='src/lib/components/**' --coverage.reportsDirectory=reports/redundancy/components src/lib/components
node scripts/redundancy-report.mjs --coverage reports/redundancy/components/per-test.json
```

For the route pages, use `--coverage.include='src/routes/**/*.svelte'` and the folder `src/routes`. Coverage does not show what a test checks. Before you delete a redundant test, move each of its checks into a test that you keep.
