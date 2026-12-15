# Sous: project instructions for agents

Sous is a self-hosted, web-only recipe manager, similar to crouton.app. Recipes are Cooklang files in a git repository: the recipe repository. The server clones the recipe repository, commits each change as the signed-in user, and syncs. One household signs in through Authelia (forward auth). Sous runs on Kubernetes.

@AGENTS.md

## Build & Test

```bash
npm run check                    # svelte-kit sync + svelte-check; must report 0 errors and 0 warnings
npx vitest run                   # all tests: project "server" (node, *.test.ts) and "client" (jsdom, *.svelte.test.ts)
npx vitest run --project client  # only component and agent tests
npx vitest run src/lib/ui        # one folder
npm run build                    # adapter-node build into build/
npx stryker run                  # mutation testing; break threshold 80%, CI fails below it
npm run verify                   # every check below, then the tests with coverage, then the build
npm run tools:install            # install the pinned Python and Go lint tools into .tools/
```

Run `npm run verify` before handoff. It stops at the first failing step. To run one check, use its script:

| Script                      | Check                                                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check`      | Prettier                                                                                                                        |
| `npm run lint`              | ESLint with `--max-warnings 0`                                                                                                  |
| `npm run lint:deps`         | dependency-cruiser layer rules (see "Conventions & Patterns")                                                                   |
| `npm run lint:unused`       | knip: unused files, exports and dependencies                                                                                    |
| `npm run lint:md`           | markdownlint                                                                                                                    |
| `npm run lint:spell`        | cspell                                                                                                                          |
| `npm run lint:secrets`      | secretlint                                                                                                                      |
| `npm run lint:editorconfig` | editorconfig-checker (needs `npm run tools:install`)                                                                            |
| `npm run lint:css`          | stylelint                                                                                                                       |
| `npm run lint:html`         | html-validate on `src/app.html`                                                                                                 |
| `npm run lint:manifest`     | the web app manifest                                                                                                            |
| `npm run lint:lockfile`     | lockfile-lint                                                                                                                   |
| `npm run lint:licenses`     | the licenses of the dependencies                                                                                                |
| `npm run lint:infra`        | hadolint, checkov, kubeconform, kube-linter, actionlint, zizmor, yamllint, shellcheck and shfmt (needs `npm run tools:install`) |

`npm run tools:install` installs the Python and Go lint tools into `.tools/`. It needs Python 3.11 or later, Go 1.21 or later, and network access. Lefthook runs a pre-commit hook (`lefthook.yml`) on the staged files. `npm run prepare` installs the hook. Run `npm run verify` as well.

The vitest coverage thresholds are 97% for statements, functions and lines, and 94% for branches. `vitest run --coverage` fails below them. CI runs the `lint`, `image`, `test` and `mutation` jobs (`.github/workflows/ci.yml`). The workflow sets `LEFTHOOK=0`.

`vite.config.ts` sets `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_NOSYSTEM=1` for the tests that use git. To smoke-test the built server, run `AUTH_MODE=none RECIPES_DIR=<tmp dir> ORIGIN=http://localhost:3000 node build`.

## Architecture Overview

- `src/lib/cooklang/`: pure, isomorphic domain code (quantities, units, aisle.conf, pantry.conf, `.menu`, `.shopping-list`, ingredient-line parsing). It is safe to import this code in the browser.
- `src/lib/server/`: server-only code.
  - `cooklang/parse.ts` wraps the `@cooklang/cooklang` WASM parser into `ParsedRecipe` (`src/lib/cooklang/types.ts`). It recovers from parser traps on timers that have no amount.
  - `git.ts` runs the git CLI. Credentials come only from environment variables, never from URLs, argv or `.git/config`.
  - `store.ts` (`RecipeStore`) indexes recipes and writes files. It commits as the user and debounces data-file commits. It syncs (fetch, `rebase -X theirs`, push) on an interval.
    - Do each read-modify-write of a data file in one `store.update(author, async (tx) => …)`. It runs under the store lock and puts the files back if the edit throws. Do not call another store writer inside the edit: the lock is not reentrant.
    - Sous makes one commit per author. A failed commit stays pending and shows in `syncStatus().lastError`.
  - `services/` (plan, pantry, household) holds the read/modify/write logic. `api/actions.ts` validates JSON bodies (`input.ts`) and dispatches actions.
  - `shopping/` is the shopping list module. `index.ts` is its interface: one function per operation, and `shoppingView(store)`. Each operation returns the shopping view that Sous built under the same store lock as the change. The browser imports only the view types (`src/lib/cooklang/shopping-view.ts`).
  - `import/` holds the URL import (SSRF-safe fetch, JSON-LD to Cooklang). It also holds an optional LLM import through the Vercel AI SDK. The LLM import works with any provider (`LLM_MODEL=provider:model`).
  - `context.ts` builds the app context from `process.env` (`config.ts`). `hooks.server.ts` authenticates every request except `/healthz`. It also maps thrown errors to statuses (`errors.ts`).
- `src/lib/ui/`: browser helpers (`api()` fetch wrapper, recipe display, search, editor snippets, timers).
- `src/lib/components/`: Svelte components that use ui-sdk parts. The shared components are `AppShell`, `PageHeader`, `EmptyState`, `RecipeImage`, `ConfirmDialog` and `Icon` (see "UI building blocks" below). `AppShell` holds the header, the nav and the sync indicator. Only the root layout uses `AppShell`.
- `src/routes/+layout.server.ts` gives every page these values:
  - `data.user` (`{ name, email }`)
  - `data.aiEnabled` (true when an LLM model is set)
  - `data.sync` (`store.syncStatus()`)
- Files in the recipe repository: `*.cook` (+ a `.jpg/.jpeg/.png/.webp/.heic` photo with the same name), `.shopping-list`, `.shopping-checked` (a log of check-offs that Sous appends to, `merge=union`), `config/aisle.conf`, `config/pantry.conf`, `config/sous.toml`, `Plans/<YYYY-Www>.menu`.
- `config/sous.toml` holds the household settings. Its first key is `pantry_subtraction` (`show` or `subtract`), the pantry subtraction mode. If the file or the key is missing, Sous uses `show`. If Sous cannot read the file, it uses `show`, and `GET /api/settings` gives the reason in `error`.
- Dinner servings in a week menu: the front matter keeps `dinner servings: 3` (the week default) and `dinner servings by day:` (overrides, ISO dates as keys). Sous also writes the result as `%servings` on each dinner recipe entry (`src/lib/cooklang/dinner.ts`). A new week file gets the default of the most recent earlier week file that has one.

### HTTP API

All routes use JSON. An error response is `{ message }` with the correct HTTP status.

| Route                    | Methods                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/recipes`           | GET `{recipes: RecipeSummary[], folders}`; POST `{text, path?, title?, folder?, message?}` → 201 summary                                                                                                                                                                                                                                                                                                             |
| `/api/recipes/[...path]` | GET `{text, parsed, summary}`; PUT `{text, path? (rename), message?}`; DELETE → 204                                                                                                                                                                                                                                                                                                                                  |
| `/api/preview`           | POST `{text}` → `ParsedRecipe`                                                                                                                                                                                                                                                                                                                                                                                       |
| `/api/history/[...path]` | GET `{history}`; `?rev=<hash>` → `{text, parsed}`                                                                                                                                                                                                                                                                                                                                                                    |
| `/api/photos/[...path]`  | PUT raw image body (jpg/png/webp/heic); POST `{url}` downloads one                                                                                                                                                                                                                                                                                                                                                   |
| `/images/[...file]`      | GET a photo from the recipe repository                                                                                                                                                                                                                                                                                                                                                                               |
| `/api/shopping`          | GET `ShoppingView`; POST `{action: add-recipes\|add-items\|update\|remove\|remove-loose-item\|check\|move-to-aisle\|clear\|remove-checked, ...}` → view. The `key` of a shopping item is `ShoppingItem.key`. `check {key, checked}` checks off the shopping item, or unchecks it if `checked` is `false`. `remove-loose-item {key}` removes its loose items. `move-to-aisle {key, aisle}` writes `config/aisle.conf` |
| `/api/plan/[week]`       | GET `WeekView` (week like `2026-W49`)                                                                                                                                                                                                                                                                                                                                                                                |
| `/api/plan`              | POST `{action: add\|remove\|move, ...}`; `{action: 'set-dinner-servings', week, date?, servings: number\|null}` sets the dinner servings of the week, or of one day if `date` is given (`null` removes the value)                                                                                                                                                                                                    |
| `/api/pantry`            | GET/POST `{pantry, aisles}`; actions save, delete, aisles, set-aisle                                                                                                                                                                                                                                                                                                                                                 |
| `/api/settings`          | GET `{household: {settings: {pantrySubtraction}, error}}`; POST `{action: 'set-pantry-subtraction', mode: 'show'\|'subtract'}` → the same view. Sous commits the change as the user at once.                                                                                                                                                                                                                         |
| `/api/sync`              | GET status; POST sync now                                                                                                                                                                                                                                                                                                                                                                                            |
| `/api/import`            | POST `{url, ai?}` or `{text}` or multipart `photos` + `note` → `Draft {text, title, imageUrl, warnings, method: 'structured'\|'ai'}` (not saved)                                                                                                                                                                                                                                                                     |

Before you call an action, read the request validation in `src/lib/server/api/actions.ts`. It gives the exact body shapes.

## Conventions & Patterns

- **SvelteKit 3 / Svelte 5 / Vite 8 / TypeScript 6.**
  - `$lib` does not exist. In routes, import with `#lib/...` and an explicit `.ts` extension (`import { api } from '#lib/ui/api.ts'`). Inside `src/lib`, relative imports stay extensionless.
  - Hook types come from `@sveltejs/kit/hooks`.
  - `$env/dynamic/private` does not exist. Server code reads `process.env`.
  - Route types come from `./$types`. After you add a route, run `npm run check` so that the types exist.
- **Svelte:**
  - Use runes only.
  - Put `interface Props` above `let { ... }: Props = $props()`.
  - Do not use module-level `$state`. Put shared state in a class, and provide the class through context.
  - Key every `{#each}` by id.
- **ui-sdk:**
  - Follow the ui-sdk skill (`.claude/skills/ui-sdk/SKILL.md` and its `references/`) and `node_modules/@ui-sdk/svelte/docs/llms.txt`.
  - Import each component from its own entry (`@ui-sdk/svelte/button`).
  - Make every control a ui-sdk part. Use `Button`, never a bare `<button>` or `<input>`.
  - Build forms with `Field` + `FieldLabel` + `Input`/`Textarea`/`Select`.
  - Use `toast()` from `@ui-sdk/svelte/toast`. The layout renders `OverlayHost` once.
  - Before anything destructive, ask with `ConfirmDialog` (see "UI building blocks"). Do not use the shared `confirm()` from `@ui-sdk/svelte/alert-dialog`. Only `ConfirmDialog` puts `data-agent-confirm` on the confirm button. As a result, an agent needs a person to press that button, and it stays harmless when an agent opens the dialog.
  - Give per-row actions their own `Menu`, with a trigger like `aria-label="Actions for Pasta"`.
  - Style with `data-slot`/state attributes and the `--ui-*` tokens in `src/app.css`.
  - Start global CSS with `@import "@ui-sdk/core/layer.css";`.
- **Testing:**
  - Test each module through its interface. "Tests" in `CODING_STANDARDS.md` says what a module is.
  - Give every interface a component test (`*.svelte.test.ts`, @testing-library/svelte, jsdom) and an agent test (`createAgent` from `@ui-sdk/svelte/agent`). In the agent test, `snapshot()` has a label for every non-offPage entry, and `act()` drives the main task.
  - Mock `fetch` and `#lib/ui/kit.ts` (navigation) rather than the network.
  - Mutation testing is mandatory. New logic in `src/lib/**/*.ts` must keep the Stryker score at or above 80%.
- **Disable comments need a reason.** Write `// eslint-disable-next-line rule -- reason`. ESLint fails on a disable comment without a `--` reason or without an effect.
- **Layer rules** (`.dependency-cruiser.cjs`, run by `npm run lint:deps`). Every rule is an error:
  - `src/lib/cooklang` does not import `src/lib/server`, `src/lib/ui`, `src/lib/components`, Svelte or `@sveltejs/*`.
  - `src/lib/ui` and `src/lib/components` do not import `src/lib/server`, except in tests.
  - Only `src/lib/server`, `*.server.ts`, `+server.ts`, `hooks.server.ts`, `app.d.ts` and tests import `src/lib/server`.
  - Outside `src/lib/server`, import `src/lib/cooklang/shopping-view.ts` only with `import type`.
  - No circular imports and no orphan modules. Entry points and tests are not orphans.
  - Production code does not import a devDependency. Svelte and `@sveltejs/kit` are the exceptions.
  - Every import resolves, and every package is in `package.json` once.
  - No deprecated Node.js core modules and no deprecated npm packages.
- **ESLint decisions.**
  - The core `no-useless-escape` allows `\&`. A lone `&` in a `v`-flag character class needs the escape, because TypeScript reports error TS1508 for it.
  - `regexp/no-useless-escape` is on. It is off only for `src/lib/v-flag-regex.test.ts`, which tests that escape.
  - `@typescript-eslint/no-floating-promises` has `ignoreVoid: false`, so `void task()` is an error. Use one of these:
    - `await` the promise.
    - In a component or a page, call `inBackground(task())` from `#lib/ui/background.ts`. If the task fails, it shows an error toast.
    - Write `void task().catch(handler)` with a handler that reports the error.
    - If the function catches all of its errors, write a disable comment that names where the errors go.
  - `no-restricted-syntax` lets `src/lib/cooklang/shopping-view.ts` export types only.
  - typescript-eslint cannot read named exports of `.svelte` files. For this reason, `createConfirmDialog` is in `confirm-dialog.svelte.ts` and the icon paths are in `icon-paths.ts`.
- **Regex timing tests.** To test that a regex runs in linear time, call `expectLinear(run, size?, label?)` from `src/test/linear.ts`.
- **Comments are rare.** Do not write JSDoc blocks on app code. Write a short `//` comment only where the code cannot say it. A comment has two lines or fewer.
- **Errors:** Throw `StoreError`/`InputError`/`ImportError` with a status. Never swallow errors silently. Write user-facing text in plain, specific English.
- **Documentation style:** Follow "Writing documentation" below. It applies to every document that you write or change.
- **Privacy:** Never send user data (names, emails, recipes) to outside services. The only exception is the LLM provider that the operator configured for imports.
- **Git:** Follow "Git and beads" below.
- **Review rules:** `CODING_STANDARDS.md` holds the judgement-call rules that a reviewer checks. Read it when you review a change or add a review rule.

## Git and beads

This section is the only source of git authority for agents in the code repository (github.com/Davidsoff/sous, branch `main`).

| Agent                                                                                          | Git authority                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The coordinating session (the session that the user talks to)                                  | It commits finished work on its working branch and pushes that branch. The working branch is the branch in the session instructions, or the integration branch that the session made for a spec. |
| A subagent with a git task from its skill (an implementer or a merger under `/implement-spec`) | It does only that task: it commits on the branch of its own worktree, or it merges into the integration branch. It does not push.                                                                |
| Any other subagent                                                                             | It does not change git state. The coordinating session commits its work.                                                                                                                         |

- A cloud session also has a Stop hook from the cloud environment, outside the code repository. When the tree has changes, the hook asks the session to commit and push. The table above gives the branch.
- Issues are beads (`bd`). The SessionStart hook (`scripts/session-start.sh`) prepares the beads database. Then it runs `bd prime`, which prints `.beads/PRIME.md`.
- Beads travel between clones only in `.beads/issues.jsonl`. `bd` exports this file after each change. Commit the export with the work.
- At the start of each session, the hook does these steps:
  1. It sets the permissions of `.beads` to 700.
  2. It sets `git config beads.role maintainer` if the role is not set. Agents write beads in this repository, not in a separate planning repository.
  3. In a fresh clone, `bd bootstrap` makes the database from `.beads/issues.jsonl`. Otherwise, `bd import` copies the rows that are newer than the local rows.
- `sync.remote` in `.beads/config.yaml` names the code repository, but the code repository holds no Dolt data. `bd bootstrap` adds it as a Dolt remote, and the hook removes that remote. Keep the line: without it, `bd` warns on each write.
- Do not run `bd dolt remote add`, `bd dolt push` or `bd dolt pull`, even when `bd` suggests it. A cloud session can push only to its own branch, so GitHub refuses a push to `refs/dolt/data` with HTTP 403 (sous-yzq).

## Writing documentation

Write all documentation about 80% of the way to ASD-STE100 Simplified Technical English (STE). This applies to current and future documentation: `README.md`, `CLAUDE.md`, `AGENTS.md`, `deploy/**/*.md`, other Markdown docs, and the descriptions in beads issues. Code comments follow the same rules when they are full sentences. It does not apply to UI text, commit messages or vendored files (`.claude/skills/ui-sdk/`, `node_modules/`, generated `.beads/README.md`).

"80% of the way" means: obey the core STE writing rules below. Use the STE approved words where a common word does the job. Technical names and terms (API, commit, container, repository, Cooklang, ingress) are permitted. Do not make a sentence less clear only to use an approved word.

Rules:

- **Short sentences.** Procedures: 20 words or fewer. Descriptions: 25 words or fewer. Paragraphs: 6 sentences or fewer.
- **One instruction per sentence.** In procedures, write each step as a command (imperative), for example "Set `ORIGIN` to the public URL." Use a numbered list for steps that must occur in sequence.
- **Active voice.** Write "Sous commits the change", not "the change is committed".
- **Simple verb tenses.** Use the simple present, simple past and simple future only. Do not use "-ing" forms as verbs.
- **One word, one meaning.** Use the same term for the same thing everywhere (for example, always "recipe repository", not also "recipe repo" or "data repo"). Do not use one word for two meanings.
- **Articles.** Keep "the", "a" and "this". Do not write in telegraph style.
- **No idioms, slang or vague words.** Do not use "simply", "just", "easily", "basically", "etc.", "and so on", or phrasal verbs that have a one-word alternative ("set up" → "configure", "find out" → "find").
- **Specific words.** Give numbers, units, names and conditions. Write "if `LLM_MODEL` is not set, AI import is off", not "AI import may not work".
- **Warnings and cautions.** Start with a short command that tells the reader what to do. Then give the reason. Put the warning before the step it applies to.
- **Tables and lists** are better than long paragraphs for settings, options and conditions.

## UI building blocks

- **`PageHeader`** `{ title, description?, actions?: Snippet }`: the only `<h1>` of the page. It sets `<title>` to "`<title>` · Sous". Use it on every page.
- **`EmptyState`** `{ title, description?, icon?: IconName, children?: Snippet }`: an `<h2>` box for empty lists and placeholders. Put its actions in `children`.
- **`RecipeImage`** `{ src: string | null | undefined, alt, aspect? = '4 / 3', loading? = 'lazy' }`: a recipe photo (`summary.image`) or a warm placeholder. It also shows the placeholder when the photo fails to load. Pass `alt=""` when the title is next to the image. The component sets `--sous-image-aspect` from `aspect`.
- **`RecipeBody`**, **`RecipeMeta`** and **`StepText`**: reuse these components for previews, history and cook mode.
  - **`RecipeBody`** `{ recipe, factor? = 1, units? = 'original' }`: ingredients + steps.
  - **`RecipeMeta`** `{ recipe, factor? = 1, showServings? = true }`: facts, source, tags, parser warnings.
  - **`StepText`** `{ pieces, timer?: Snippet }`: one step. To make timers clickable, pass `timer`.
- **`ConfirmDialog`** `{ ask }`: the alert dialog for destructive actions. Use it in this sequence:
  1. Create `const ask = createConfirmDialog()` (exported from `confirm-dialog.svelte.ts`).
  2. Render `<ConfirmDialog {ask} />` once.
  3. Call `if (!(await ask({ title, description?, confirmLabel, cancelLabel? = 'Cancel', agentConfirm })) return;`.

  `agentConfirm` is the sentence that a person approves for an agent ("Deletes the recipe Pasta"). Give the confirm button a text that is different from the text of the trigger ("Delete forever" for "Delete").

- **`CreatableCombobox`** `{ label, placeholder, noun, options, value (bindable), query (bindable), maxlength? }`: a combobox for "pick one or type a new one". It shows "New `<noun>` “`<query>`”" when no option matches. Read the result as `query.trim() || value`.
- **`DialogActions`** `{ error (bindable), confirmLabel, action }`: the footer of a form dialog. It shows `error` as an alert, a Cancel button and the confirm button. If `action` throws, the dialog stays open and the error message shows. Throw an `Error` with a plain message for a validation problem.
- **`ServingsInput`** `{ value (bindable), label?, disabled?, placeholder?, onCommit?, class? }`: a number input for servings (1 to 100) with the "Fewer servings" and "More servings" buttons. Put it in a `Field` with a `FieldLabel`, or give it a `label`. `onCommit` gets the value when the edit ends. `class` goes on the input group.
- **`UnitsField`** `{ units? (bindable), label? = 'Units', description? }`: the Original, Metric and Imperial choice. It loads the choice from the browser storage and saves each change. If the browser does not keep the choice, it shows a toast.
- **`Logo`** `{ size?, wordmark? = true }`: the pot mark in `--ui-primary` and the word "Sous" as text. The mark is decorative (`aria-hidden`). `size` is the CSS height of the mark (default `1.75rem`, or the inherited `--logo-size`). The component sets `--logo-mark-size` on the mark. The header uses it in the home link. `static/logo.svg` and `static/logo-dark.svg` are standalone copies with the text as paths. The app icon stays `src/lib/assets/favicon.svg`.
- **`Icon`** `{ name: IconName, class? }`: decorative 24px stroke icons (`aria-hidden`). The names and paths are in `icon-paths.ts`. `Icon.svelte` re-exports `IconName`. To add an icon, append a path to `icon-paths.ts`.
- **Links an agent should follow**: make each one a `Button` that renders as a link: `<Button>{#snippet render({ props })}<a {...props} href="/new">New recipe</a>{/snippet}</Button>`. `createAgent` cannot see a plain `<a>`. `data-variant="solid"` on the `Button` marks the main action of the page.
- **Theme** (`src/app.css`): these tokens are available:
  - the `--ui-*` tokens
  - `--sous-surface`: cards
  - `--sous-accent-soft`: soft highlight fill
  - `--sous-success` and `--sous-warning`: text-safe on the background and on `--ui-muted`
  - `--sous-font-display`: headings
  - `--sous-page-width` and `--sous-gutter`
  - `--sous-tabbar-height`: keep fixed or sticky UI at the bottom above the phone tab bar

  Phones are `(width <= 40rem)`. `data-print-hide` removes an element from print. `.visually-hidden` hides text but keeps it for screen readers.

- After a mutation, call `refresh()` from `#lib/ui/kit.ts`. Then the page data and the sync indicator in the header update.
  - If the response already holds the new page data, put it in the page and call `refreshSync()` instead. It reruns only the root layout load (`depends('sous:sync')`). The page data stays the same, and the sync indicator updates. The shopping page does this.
  - Keep the response in a writable `$derived` of a `$derived` that holds the plain value (`const serverView = $derived(data.view); let view = $derived(serverView)`). If the page reads `data.view` directly, a layout rerun resets `view`.
- To send a change, use `mutate(request, { failure, success?, successToast?, after? = refresh })` from `#lib/ui/mutate.ts`. It returns `true` or `false`. If `request` throws, it shows a toast with the `failure` title ("Couldn’t delete Pasta") and the error message as the description. Otherwise it shows the `success` toast and calls `after` with the result.

## How to test a page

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

## Agent skills

### Issue tracker

Issues are beads in the local beads database (`bd`), not GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default role names are the bd label strings. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the root of the code repository. See `docs/agents/domain.md`.
