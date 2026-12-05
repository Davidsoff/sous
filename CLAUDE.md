# Sous: project instructions for agents

Sous is a self-hosted, web-only recipe manager in the spirit of crouton.app. Recipes are Cooklang files in a git repository; the server clones it, commits every change as the signed-in user and syncs. One household signs in through Authelia (forward auth). Runs on Kubernetes.

@AGENTS.md

<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:1105d646 -->
## Beads Issue Tracker

This project uses **bd (beads)** for issue tracking. Run `bd prime` to see full workflow context and commands.

### Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work
bd close <id>         # Complete work
```

### Rules

- Use `bd` for ALL task tracking — do NOT use TodoWrite, TaskCreate, or markdown TODO lists
- Run `bd prime` for detailed command reference and session close protocol
- Use `bd remember` for persistent knowledge — do NOT use MEMORY.md files

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/core-concepts/sync-concepts.md for details and anti-patterns.

## Agent Context Profiles

The managed Beads block is task-tracking guidance, not permission to override repository, user, or orchestrator instructions.

- **Conservative (default)**: Use `bd` for task tracking. Do not run git commits, git pushes, or Dolt remote sync unless explicitly asked. At handoff, report changed files, validation, and suggested next commands.
- **Minimal**: Keep tool instruction files as pointers to `bd prime`; use the same conservative git policy unless active instructions say otherwise.
- **Team-maintainer**: Only when the repository explicitly opts in, agents may close beads, run quality gates, commit, and push as part of session close. A current "do not commit" or "do not push" instruction still wins.

## Session Completion

This protocol applies when ending a Beads implementation workflow. It is subordinate to explicit user, repository, and orchestrator instructions.

1. **File issues for remaining work** - Create beads for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **Handle git/sync by active profile**:
   ```bash
   # Conservative/minimal/default: report status and proposed commands; wait for approval.
   git status

   # Team-maintainer opt-in only, unless current instructions forbid it:
   git pull --rebase
   git push
   git status
   ```
5. **Hand off** - Summarize changes, validation, issue status, and any blocked sync/commit/push step

**Critical rules:**
- Explicit user or orchestrator instructions override this Beads block.
- Do not commit or push without clear authority from the active profile or the current user request.
- If a required sync or push is blocked, stop and report the exact command and error.
<!-- END BEADS INTEGRATION -->


## Build & Test

```bash
npm run check                    # svelte-kit sync + svelte-check; must report 0 errors and 0 warnings
npx vitest run                   # all tests: project "server" (node, *.test.ts) and "client" (jsdom, *.svelte.test.ts)
npx vitest run --project client  # only component and agent tests
npx vitest run src/lib/ui        # one folder
npm run build                    # adapter-node build into build/
npx stryker run                  # mutation testing; break threshold 80%, CI fails below it
```

Tests that touch git set `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_NOSYSTEM=1` through `vite.config.ts`. Smoke-run the built server with `AUTH_MODE=none RECIPES_DIR=<tmp dir> ORIGIN=http://localhost:3000 node build`.

## Architecture Overview

- `src/lib/cooklang/`: pure, isomorphic domain code (quantities, units, aisle.conf, pantry.conf, `.menu`, `.shopping-list`, ingredient-line parsing). Safe to import from the browser.
- `src/lib/server/`: server only.
  - `cooklang/parse.ts` wraps the `@cooklang/cooklang` WASM parser into `ParsedRecipe` (`src/lib/cooklang/types.ts`). It recovers from parser traps on timers without an amount.
  - `git.ts` runs the git CLI; credentials come only from env vars (never URLs, argv or `.git/config`).
  - `store.ts` (`RecipeStore`) indexes recipes, writes files, commits as the user, debounces data-file commits, syncs (pull --rebase, push) on an interval.
  - `services/` (shopping, plan, pantry) hold the read/modify/write logic; `api/actions.ts` validates JSON bodies (`input.ts`) and dispatches actions.
  - `import/`: URL import (SSRF-safe fetch, JSON-LD to Cooklang) and an optional, provider-agnostic LLM import via the Vercel AI SDK (`LLM_MODEL=provider:model`).
  - `context.ts` builds the app context from `process.env` (`config.ts`); `hooks.server.ts` authenticates every request except `/healthz` and maps thrown errors to statuses (`errors.ts`).
- `src/lib/ui/`: browser helpers (`api()` fetch wrapper, recipe display, search, editor snippets, timers).
- `src/lib/components/`: Svelte components built from ui-sdk parts. Shared ones (see "UI building blocks" below): `AppShell` (header, nav, sync indicator; used only by the root layout), `PageHeader`, `EmptyState`, `RecipeImage`, `ConfirmDialog`, `Icon`.
- `src/routes/+layout.server.ts` gives every page `data.user` (`{ name, email }`), `data.aiEnabled` (an LLM model is set) and `data.sync` (`store.syncStatus()`).
- Data files in the recipe repo: `*.cook` (+ same-name `.jpg/.png/.webp` photo), `.shopping-list`, `.shopping-checked` (append-only, `merge=union`), `config/aisle.conf`, `config/pantry.conf`, `Plans/<YYYY-Www>.menu`.

### HTTP API (all JSON; errors are `{ message }` with a proper status)

| Route | Methods |
| --- | --- |
| `/api/recipes` | GET `{recipes: RecipeSummary[], folders}`; POST `{text, path?, title?, folder?, message?}` → 201 summary |
| `/api/recipes/[...path]` | GET `{text, parsed, summary}`; PUT `{text, path? (rename), message?}`; DELETE → 204 |
| `/api/preview` | POST `{text}` → `ParsedRecipe` |
| `/api/history/[...path]` | GET `{history}`; `?rev=<hash>` → `{text, parsed}` |
| `/api/photos/[...path]` | PUT raw image body (jpg/png/webp/heic); POST `{url}` downloads one |
| `/images/[...file]` | GET a repo photo |
| `/api/shopping` | GET `ShoppingView`; POST `{action: add-recipes|add-items|update|remove|remove-items|check|clear|remove-checked, ...}` → view |
| `/api/plan/[week]` | GET `WeekView` (week like `2026-W49`) |
| `/api/plan` | POST `{action: add|remove|move, ...}` |
| `/api/pantry` | GET/POST `{pantry, aisles}`; actions save, delete, aisles, set-aisle |
| `/api/sync` | GET status; POST sync now |
| `/api/import` | POST `{url, ai?}` or `{text}` or multipart `photos` + `note` → `Draft {text, title, imageUrl, warnings, method}` (not saved) |

Read the request validation in `src/lib/server/api/actions.ts` for exact body shapes before calling an action.

## Conventions & Patterns

- **SvelteKit 3 / Svelte 5 / Vite 8 / TypeScript 6.** `$lib` does not exist: import with `#lib/...` and an explicit `.ts` extension from routes (`import { api } from '#lib/ui/api.ts'`); relative imports inside `src/lib` stay extensionless. Hook types come from `@sveltejs/kit/hooks`. There is no `$env/dynamic/private`; server code reads `process.env`. Route types come from `./$types` (run `npm run check` after adding a route so they exist).
- **Svelte:** runes only; `interface Props` above `let { ... }: Props = $props()`; no module-level `$state` (put shared state in a class provided through context); key every `{#each}` by id.
- **ui-sdk:** follow the ui-sdk skill (`.claude/skills/ui-sdk/SKILL.md` and its `references/`) and `node_modules/@ui-sdk/svelte/docs/llms.txt`. Import each component from its own entry (`@ui-sdk/svelte/button`). Every control is a ui-sdk part: `Button`, never a bare `<button>` or `<input>`; forms use `Field` + `FieldLabel` + `Input`/`Textarea`/`Select`. Use `toast()` from `@ui-sdk/svelte/toast` (the layout renders `OverlayHost` once). Ask before anything destructive with `ConfirmDialog` (see "UI building blocks"), not the shared `confirm()` from `@ui-sdk/svelte/alert-dialog`: only `ConfirmDialog` puts `data-agent-confirm` on the confirm button, so an agent needs a person to press it while opening the dialog stays harmless. Per-row actions get their own `Menu` with a trigger like `aria-label="Actions for Pasta"`. Style with `data-slot`/state attributes and the `--ui-*` tokens in `src/app.css`; global CSS starts with `@import "@ui-sdk/core/layer.css";`.
- **Testing:** every module gets tests; every interface gets a component test (`*.svelte.test.ts`, @testing-library/svelte, jsdom) and an agent test (`createAgent` from `@ui-sdk/svelte/agent`: `snapshot()` has a label for every non-offPage entry, `act()` drives the main task). Mock `fetch` and `#lib/ui/kit.ts` (navigation) rather than the network. Mutation testing is mandatory: new logic in `src/lib/**/*.ts` must keep the Stryker score at or above 80%.
- **Comments are rare.** No JSDoc blocks on app code; a short `//` comment only where the code can't say it, at most two lines.
- **Errors:** throw `StoreError`/`InputError`/`ImportError` with a status; never swallow errors silently. User-facing text is plain, specific English.
- **Privacy:** never send user data (names, emails, recipes) to outside services except the LLM provider the operator configured for imports.
- **Git:** the repo is github.com/Davidsoff/sous (branch `main`). Agents working on an issue never commit or push; the coordinating session commits finished work after each batch.

## UI building blocks

- **`PageHeader`** `{ title, description?, actions?: Snippet }`: the page's only `<h1>`, and sets `<title>` to "<title> · Sous". Use it on every page.
- **`EmptyState`** `{ title, description?, icon?: IconName, children?: Snippet }`: an `<h2>` box for empty lists and placeholders; `children` holds its actions.
- **`RecipeImage`** `{ src: string | null | undefined, alt, aspect? = '4 / 3', loading? = 'lazy' }`: a recipe photo (`summary.image`) or a warm placeholder, also when the photo fails to load. Pass `alt=""` when the title sits next to it.
- **`RecipeBody`** `{ recipe, factor? = 1, units? = 'original' }` (ingredients + steps), **`RecipeMeta`** `{ recipe, factor? = 1, showServings? = true }` (facts, source, tags, parser warnings) and **`StepText`** `{ pieces, timer?: Snippet }` (one step; pass `timer` to make timers clickable). Reuse them for previews, history and cook mode.
- **`ConfirmDialog`** `{ ask }`: the alert dialog for destructive actions. Create `const ask = createConfirmDialog()` (exported from `ConfirmDialog.svelte`), render `<ConfirmDialog {ask} />` once, then `if (!(await ask({ title, description?, confirmLabel, cancelLabel? = 'Cancel', agentConfirm })) return;`. `agentConfirm` is the sentence a person approves for an agent ("Deletes the recipe Pasta"); give the confirm button text that differs from the trigger's ("Delete forever" for "Delete").
- **`Icon`** `{ name: IconName, class? }`: decorative 24px stroke icons (`aria-hidden`). Names live in `Icon.svelte`; add one by appending a path there.
- **Links an agent should follow** are a `Button` rendered as a link: `<Button>{#snippet render({ props })}<a {...props} href="/new">New recipe</a>{/snippet}</Button>`. A plain `<a>` is invisible to `createAgent`. `data-variant="solid"` on the `Button` marks the page's main action.
- **Theme** (`src/app.css`): the `--ui-*` tokens plus `--sous-surface` (cards), `--sous-accent-soft` (soft highlight fill), `--sous-success` and `--sous-warning` (text-safe on the background and `--ui-muted`), `--sous-font-display` (headings), `--sous-page-width`, `--sous-gutter`, and `--sous-tabbar-height` (keep fixed or sticky bottom UI above the phone tab bar). Phones are `(max-width: 40rem)`. `data-print-hide` leaves an element out of print; `.visually-hidden` hides text but keeps it for screen readers.
- After a mutation, call `refresh()` from `#lib/ui/kit.ts` so the page data and the header's sync indicator update.

## How to test a page

`src/test/setup.ts` runs before every `*.svelte.test.ts`: it stubs what jsdom lacks for ui-sdk popups, `URL.createObjectURL` and `matchMedia`, turns on `__UI_SDK_STRICT__` (development warnings fail the test) and unmounts after each test. Don't add stubs in test files; ask for a change to the setup file instead.

- Put `page.svelte.test.ts` (wiring) and `page.agent.svelte.test.ts` (one `createAgent` per file) next to the route's `+page.svelte`, and `Thing.svelte.test.ts` next to a component. Render a page with all its props, or the type check fails: `render(Page, { data, params, form: undefined } as unknown as PageProps)` with `PageProps` from `./$types` (see `src/routes/recipes/[...path]/page.svelte.test.ts`).
- Mock navigation and the network, never the server: `#lib/ui/kit.ts` (the mock also covers relative imports of it) and `fetch` with `vi.stubGlobal`. Pages that read `$app/state` mock it too: `vi.mock('$app/state', () => ({ page }))`, as `src/routes/error.svelte.test.ts` does.
- `src/test/setup.ts` keeps one overlay host attached for the whole run (`overlays.attachHost()`), because the toaster checks for a host about a second after the first toast and that check can land between tests. Don't detach it in a test.
- Toasts need the host (`ConfirmDialog` renders in place and doesn't): `render(OverlayHost)` from `@ui-sdk/svelte/overlays` beside the page, then `await screen.findByText('Saved')`. Call `toast.dismiss()` in `afterEach`, since the toaster outlives the test.
- jsdom can't follow links; `src/lib/components/AppShell.agent.svelte.test.ts` records the clicked `href` with a document click listener.

The agent test skeleton:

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
