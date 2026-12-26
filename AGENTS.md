# Sous: project instructions for agents

Sous is a self-hosted, web-only recipe manager, similar to crouton.app. Recipes are Cooklang files in a git repository: the recipe repository. The server clones the recipe repository, commits each change as the signed-in user, and syncs. One household signs in through Authelia (forward auth). Sous runs on Kubernetes.

## Build & Test

Run `npm run verify` before handoff. It runs every check, the tests with coverage and the build, also after a failure, in about 3 minutes. It shows the output of each step that failed, and its last line names them. To run one check, use its script in `package.json`, for example `npm run lint:deps`.

```bash
npm run tools:install                     # the pinned tools for lint:infra and lint:editorconfig; run it before the first verify
npx vitest run --project client           # only the component and agent tests; the other project is "server"
npx vitest run src/lib/ui                 # one folder
npx vitest run --coverage                 # names each file and metric below the threshold
npm run test:mutation:files -- <file>...  # Stryker on the named files only
npm run test:mutation                     # Stryker on all files
```

- **Thresholds.** Each file in the coverage report needs 100% statements, branches, functions and lines, the Svelte files and the rune files included. CI fails if the Stryker score is below 80%.
- **Machine lock.** The tests and the build of `npm run verify`, the two Stryker scripts and `npm run report:redundancy` hold one lock for the whole machine (`scripts/lock.sh`). Thus they wait for each other, also from different worktrees. Start Stryker with these scripts, not with `npx stryker`, which does not take the lock.
- **Redundancy report.** `npm run report:redundancy` finds the redundant tests in about 2 hours. To make the report for a branch on GitHub, start the Redundancy report workflow by hand. Choose the branch in "Use workflow from". That run does not stop when an agent session stops.
- **Smoke test of the built server.** Run `AUTH_MODE=none RECIPES_DIR=<tmp dir> ORIGIN=http://localhost:3000 node build`.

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
  - `supermarket/` is the supermarket module: the review of the shopping items that are left to buy, the proposals, the product matches and the fill, for one supermarket. `index.ts` is its interface. The browser imports only `supermarket.ts` and `pack-count.ts` from `src/lib/cooklang/`.
    - Each supermarket has one adapter (`adapter.ts`), and the other files do not know which supermarket they handle. `ranking.ts` finds the products for the words of an ingredient.
    - Albert Heijn: `product-file.ts` downloads the public daily product file of Checkjebon and keeps the Albert Heijn part in memory. The download occurs only when a user opens or changes a review, or searches, and the copy is older than 24 hours.
    - Picnic: `picnic-client.ts` is the only file that imports `picnic-api`. `picnic-connection.ts` holds the Picnic account and its session key, in an encrypted file outside the recipe repository (`secret-file.ts`, ADR 0012). Send each request that uses the account through `PicnicConnection.request()`. It stops all requests for one hour after a block, also after a restart, and it deletes a refused session key. `picnic-results.ts` keeps the search results for 24 hours. The review never sends a search: the page searches for one item at a time. A fill adds one product, then saves its items as in basket, then adds the next one. Do not send a product again after an error, because Picnic can have it all the same.
  - `import/` holds the URL import (SSRF-safe fetch, JSON-LD to Cooklang). It also holds an optional LLM import through the Vercel AI SDK. The LLM import works with any provider (`LLM_MODEL=provider:model`).
  - `context.ts` builds the app context from `process.env` (`config.ts`). `hooks.server.ts` authenticates every request except `/healthz`. It also maps thrown errors to statuses (`errors.ts`).
- `src/lib/ui/`: browser helpers (`api()` fetch wrapper, recipe display, search, editor snippets, timers).
- `src/lib/components/`: Svelte components that use ui-sdk parts. The shared components include `AppShell`, `PageHeader`, `EmptyState`, `RecipeImage`, `DayLabel`, `Notice`, `WarningText`, `ConfirmDialog` and `Icon` (see `docs/ui-building-blocks.md` for all of them). `AppShell` holds the header, the nav, the sync indicator and the week rail. Only the root layout uses `AppShell`.
- `src/routes/+layout.server.ts` gives every page these values:
  - `data.user` (`{ name, email }`)
  - `data.aiEnabled` (true when an LLM model is set)
  - `data.sync` (`store.syncStatus()`)
  - `data.today` (the date of the server) and `data.currentWeeks` (the week menu of the current week; see "Today and the current week" in `docs/ui-building-blocks.md`)
- Files in the recipe repository: `*.cook` (+ a `.jpg/.jpeg/.png/.webp/.heic` photo with the same name), `.shopping-list`, `.shopping-checked` (a log of check-offs that Sous appends to, `merge=union`), `.shopping-in-basket` (a log of the amounts in basket, `merge=union`, see ADR 0006), `config/aisle.conf`, `config/pantry.conf`, `config/sous.toml`, `config/product-matches.toml`, `Plans/<YYYY-Www>.menu`.
- `config/sous.toml` holds the household settings. Each key is optional. If a key has a wrong value, Sous uses the default of that key only. If the file is not TOML, Sous uses the default of each key. `GET /api/settings` gives the reason in `error`. These are the keys:
  - `pantry_subtraction` (`show` or `subtract`, default `show`): the pantry subtraction mode.
  - `supermarkets` (a list of ids, for example `["albert-heijn"]`, default empty): the supermarkets that are on.
  - `prefer_organic` (`true` or `false`, default `false`): organic products come first in the proposals for a new product match.
- `config/product-matches.toml` holds the product matches, one table for each supermarket and ingredient: `[albert-heijn.courgette]` with `id`, `name`, an optional `pack_size` and an optional `from_address`. The ingredient is the common name. If the file is wrong, the review answers 409 and Sous does not change the file. Sous keeps the keys that it does not know (`src/lib/cooklang/product-matches.ts`). A match whose product is no longer in the product file counts as new again. The exception is `from_address = true`: the product comes from a pasted address that the product file did not have.
- Dinner servings in a week menu: the front matter keeps `dinner servings: 3` (the week default) and `dinner servings by day:` (overrides, ISO dates as keys). Sous also writes the result as `%servings` on each dinner recipe entry (`src/lib/cooklang/dinner.ts`). A new week file gets the default of the most recent earlier week file that has one.

## Conventions & Patterns

- **SvelteKit 3 / Svelte 5 / Vite 8 / TypeScript 6.**
  - `$lib` does not exist. In routes, import with `#lib/...` and an explicit `.ts` extension (`import { api } from '#lib/ui/api.ts'`). Inside `src/lib`, relative imports stay extensionless.
  - Hook types come from `@sveltejs/kit/hooks`.
  - `$env/dynamic/private` does not exist. Server code reads `process.env`.
  - Route types come from `./$types`. After you add a route, run `npm run check` so that the types exist.
- **Testing:**
  - Test each module through its interface. "Tests" in `CODING_STANDARDS.md` says what a module is.
  - Give every interface an agent test (`createAgent` from `@ui-sdk/svelte/agent`). In the agent test, `snapshot()` has a label for every non-offPage entry, and `act()` drives the main task. Add a component test (`*.svelte.test.ts`, @testing-library/svelte, jsdom) only where it covers code or kills a mutant that the agent test does not.
  - Mock `fetch` and `#lib/ui/kit.ts` (navigation) rather than the network.
  - Mutation testing is mandatory. Stryker mutates the TypeScript in `src/lib`, `src/routes` and `tooling`, and `src/hooks.server.ts`. It does not mutate Svelte files, rune files, tests, test helpers or fixtures. New logic must keep the Stryker score at or above 80%.
  - Keep the test suite minimal: follow "Give each new test a mutant kill or coverage of its own" in `CODING_STANDARDS.md`.
- **Disable comments need a reason.** Write `// eslint-disable-next-line rule -- reason`. ESLint fails on a disable comment without a `--` reason or without an effect.
- **Layer rules** (`.dependency-cruiser.cjs`, run by `npm run lint:deps`). Every rule is an error:
  - `src/lib/cooklang` does not import `src/lib/server`, `src/lib/ui`, `src/lib/components`, Svelte or `@sveltejs/*`.
  - `src/lib/ui` and `src/lib/components` do not import `src/lib/server`, except in tests.
  - Only `src/lib/server`, `*.server.ts`, `+server.ts`, `hooks.server.ts`, `app.d.ts` and tests import `src/lib/server`.
  - Outside `src/lib/server`, import `src/lib/cooklang/shopping-view.ts` only with type-only imports (`import type` or `import { type X }`).
  - No circular imports and no orphan modules. Entry points and tests are not orphans.
  - Only `src/lib/server/supermarket/picnic-client.ts` imports `picnic-api`.
  - Production code does not import a devDependency. Svelte and `@sveltejs/kit` are the exceptions.
  - Every import resolves, and every package is in `package.json` once.
  - No deprecated Node.js core modules and no deprecated npm packages.
- **Regex timing tests.** To test that a regex runs in linear time, call `expectLinear(run, size?, label?)` from `src/test/linear.ts`.
- **Errors:** Throw `StoreError`/`InputError`/`ImportError` with a status. Never swallow errors silently. Write user-facing text in plain, specific English.
- **Privacy:** Never send user data (names, emails, recipes) to outside services. The exceptions are:
  - The LLM provider that the operator configured for imports.
  - A supermarket that the household turned on. Sous may send it ingredient names, product ids and pack counts, only when a user opens the review, searches or fills a basket. The Picnic sign-in may send the email address and the password. Recipes and names of users never go out.
- **Git:** Follow "Git and beads" below.

## Task docs

- Before you use ui-sdk: follow the ui-sdk skill (`.agents/skills/ui-sdk`) and read `node_modules/@ui-sdk/svelte/docs/llms.txt`. To build a new component, also search `node_modules/@ui-sdk/svelte/docs/core.md` by heading, and read `rendering.md` in the same folder.
- Before you write or change a `.svelte` or `.svelte.ts` file: read `docs/ui-building-blocks.md` (the Svelte and ui-sdk rules, the shared components, the theme tokens and the mutation pattern).
- Before you write or change a `*.svelte.test.ts` file, or change how a page looks: read `docs/page-tests.md` (the test setup, the mocks, the agent test skeleton, and the review and screenshots in a real browser).
- Before you fix an ESLint error: read `docs/eslint.md` (the alternatives for `void task()`, an `&` in a `v`-flag regex, and the exports that ESLint limits).
- Before you add, change or call a route: read `docs/http-api.md` (the HTTP routes and their JSON bodies).
- Before you write or change a Markdown document, a bead description or a full-sentence code comment: read `docs/writing-documentation.md` (the Simplified Technical English rules).
- Before you write code, review a change or add a review rule: read `CODING_STANDARDS.md` (the judgement-call rules for tests, names and comments).

## Git and beads

This section is the only source of git authority for agents in the code repository (github.com/Davidsoff/sous, branch `main`).

| Agent                                                                                          | Git authority                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The coordinating session (the session that the user talks to)                                  | It commits finished work on its working branch and pushes that branch. The working branch is the branch in the session instructions, or the integration branch that the session made for a spec. Under `/implement-spec`, it also merges the tested branches into the integration branch. |
| A subagent with a git task from its skill (an implementer or a merger under `/implement-spec`) | It does only that task: it commits on the branch of its own worktree, or it merges a branch that has a conflict into the integration branch. It does not push.                                                                                                                            |
| Any other subagent                                                                             | It does not change git state. The coordinating session commits its work.                                                                                                                                                                                                                  |

- Under `/implement-spec`, make each implementer worktree with `scripts/worktree.sh <new branch> <integration branch>`. It starts from the current tip of the integration branch, installs `node_modules`, links `.tools` and prints the path. It does not claim the bead.
- A cloud session also has a Stop hook from the cloud environment, outside the code repository. When the tree has changes, the hook asks the session to commit and push. The table above gives the branch.
- Issues are beads (`bd`). Agents write beads in this repository, not in a separate planning repository. The SessionStart hook (`scripts/session-start.sh`, its comments give the steps) gives each session a current beads database and prints `.beads/PRIME.md`.
- Beads travel between clones only in `.beads/issues.jsonl`. `bd` exports this file after each change (`export.interval` in `.beads/config.yaml`). Commit the export with the work.
- Keep the `sync.remote` line in `.beads/config.yaml`: without it, `bd` warns on each write. The code repository holds no Dolt data.
- Do not run `bd dolt remote add`, `bd dolt push` or `bd dolt pull`, even when `bd` suggests it. A cloud session can push only to its own branch, so GitHub refuses a push to `refs/dolt/data` with HTTP 403 (sous-yzq).

## Agent files

- Keep the agent instructions in `AGENTS.md`. Claude Code reads `AGENTS.md` only when no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` exists in the working directory or above it.
- Keep the skills in `.agents/skills/`. Claude Code reads skills only from `.claude/skills/`, so `.claude/skills` is a symlink to `../.agents/skills`.
- `.claude/settings.json` holds the Claude Code hooks and permissions. No tool-agnostic format exists for them.

## Agent skills

### Issue tracker

Issues are beads in the local beads database (`bd`), not GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default role names are the bd label strings. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the root of the code repository. See `docs/agents/domain.md`.
