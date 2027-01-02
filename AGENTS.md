# Sous: project instructions for agents

Sous is a self-hosted, web-only recipe manager, similar to crouton.app. Recipes are Cooklang files in a git repository: the recipe repository. The server clones the recipe repository, commits each change as the signed-in user, and syncs. One household signs in through Authelia (forward auth). Sous runs on Kubernetes.

## Build & Test

Before `npm run verify`, stage your changes and run `npx lefthook run pre-commit`. It finds lint and spelling errors in the staged files in less than 1 minute. Run `npm run verify` before handoff. It runs every check, the tests with coverage and the build, also after a failure, in about 3 minutes. It shows the output of each step that failed, and its last line names them. To run one check, use its script in `package.json`, for example `npm run lint:deps`.

```bash
npm run tools:install                     # the pinned tools for lint:infra and lint:editorconfig; run it before the first verify
npx vitest run --project client           # only the component and agent tests; the other project is "server"
npx vitest run src/lib/ui                 # one folder
npx vitest run --coverage                 # names each file and metric below the threshold
npm run browser:check                     # layout and offline facts in a real browser, not part of verify
npm run test:mutation:files -- <file>...  # Stryker on the named files only
npm run test:mutation                     # Stryker on all files
```

- **Thresholds.** Each file in the coverage report needs 100% statements, branches, functions and lines, the Svelte files and the rune files included. CI fails if the Stryker score is below 95%.
- **Machine lock.** The tests and the build of `npm run verify`, the two Stryker scripts and `npm run report:redundancy` hold one lock for the whole machine (`scripts/lock.sh`). Thus they wait for each other, also from different worktrees. Start Stryker with these scripts, not with `npx stryker`, which does not take the lock.
- **Smoke test of the built server.** Run `AUTH_MODE=none RECIPES_DIR=<tmp dir> ORIGIN=http://localhost:3000 node build`.

## Architecture Overview

- `src/lib/cooklang/`: pure, isomorphic domain code (quantities, units, aisle.conf, pantry.conf, `.menu`, `.shopping-list`, ingredient-line parsing). It is safe to import this code in the browser.
- `src/lib/server/`: server-only code.
  - `cooklang/parse.ts` wraps the `@cooklang/cooklang` WASM parser into `ParsedRecipe` (`src/lib/cooklang/types.ts`). It recovers from parser traps on timers that have no amount.
  - `git.ts` runs the git CLI. Credentials come only from environment variables, never from URLs, argv or `.git/config`.
  - `store.ts` (`RecipeStore`) indexes recipes and writes files. It commits as the user and debounces data-file commits. It syncs (fetch, `rebase -X theirs`, push) on an interval.
    - Do each read-modify-write of a data file in one `store.update(author, async (tx) => …)`. It runs under the store lock and puts the files back if the edit throws. Do not start another store change inside the edit: Sous refuses it with an error.
    - Each recipe, photo and data change goes through `changeLocked()`. It puts each touched file and the recipe index back if a write fails. `syncStatus().lastError` names a file that Sous could not put back.
    - Each commit has one author. A recipe or photo change gets a commit of its own. A failed commit stays pending and shows in `syncStatus().lastError`.
    - `readData()` gives an empty text only for a file that does not exist. It throws an error that names a file that Sous cannot read.
  - `services/` (week menu, plan, pantry, household) holds the read/modify/write logic. `week-menu.ts` owns the week menu files: it reads them for the plan and the shopping list and makes each edit. `plan.ts` builds the view of a week. `api/actions.ts` validates JSON bodies (`input.ts`) and dispatches actions.
  - `shopping/` is the shopping list module. `index.ts` is its interface: one function per operation, and `shoppingView(store)`. Each operation returns the shopping view that Sous built under the same store lock as the change. The browser imports only the view types (`src/lib/cooklang/shopping-view.ts`).
  - `supermarket/` is the supermarket module: the review, the proposals, the product matches and the fill, for one supermarket. `index.ts` is its interface. The browser imports only `supermarket.ts` and `pack-count.ts` from `src/lib/cooklang/`.
    - Send each request that uses the Picnic account through `PicnicConnection.request()`. It sends nothing during a block.
    - Do not send a product again after an error, because Picnic can have it all the same.
  - `import/` holds the URL import (SSRF-safe fetch, JSON-LD to Cooklang). It also holds an optional LLM import through the Vercel AI SDK. The LLM import works with any provider (`LLM_MODEL=provider:model`).
  - `context.ts` builds the app context from `process.env` (`config.ts`). `hooks.server.ts` authenticates every request except `/healthz`. It also maps thrown errors to statuses (`errors.ts`).
- `src/lib/ui/`: browser helpers (`api()` fetch wrapper, recipe display, search, editor snippets, timers).
- `src/lib/components/`: Svelte components that use ui-sdk parts. `docs/ui-building-blocks.md` lists the shared components.
- `src/routes/+layout.server.ts` gives each page its shared data, such as `data.user` (see "Page data" in `docs/ui-building-blocks.md`).
- The recipe repository holds the recipes (`*.cook`), their photos and the data files. "What Sous writes in the recipe repository" in `README.md` lists each file.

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
  - Mutation testing is mandatory. Stryker mutates the TypeScript in `src/lib`, `src/routes` and `tooling`, and `src/hooks.server.ts`. It does not mutate Svelte files, rune files, tests, test helpers or fixtures. New logic must keep the Stryker score at or above 95%.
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
- Before you make the redundancy report: read "The redundancy report" in `docs/page-tests.md`.
- Before you fix an ESLint error: read `docs/eslint.md` (the alternatives for `void task()`, an `&` in a `v`-flag regex, and the exports that ESLint limits).
- Before you add, change or call a route: read `docs/http-api.md` (the HTTP routes and their JSON bodies).
- Before you change `src/lib/server/supermarket/`: read `docs/supermarket-module.md` (its files, Albert Heijn and Picnic).
- Before you change code that reads or writes `config/sous.toml`, `config/product-matches.toml` or the dinner servings in a week menu: read `docs/data-files.md` (the keys, the defaults and the result of a wrong file).
- Before you write or change a Markdown document, a bead description or a full-sentence code comment: read `docs/writing-documentation.md` (the Simplified Technical English rules).
- Before you write code, review a change or add a review rule: read `CODING_STANDARDS.md` (the judgement-call rules for tests, names and comments).

## Git and beads

This section is the only source of git authority for agents in the code repository (code.thuis.davidsoff.nl/david/sous on Forgejo, branch `main`).

| Agent                                                                                          | Git authority                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The coordinating session (the session that the user talks to)                                  | It commits finished work on its working branch and pushes that branch. The working branch is the branch in the session instructions, or the integration branch that the session made for a spec. Under `/implement-spec`, it also merges the tested branches into the integration branch. |
| A subagent with a git task from its skill (an implementer or a merger under `/implement-spec`) | It does only that task. An implementer commits on the branch of its worktree. A merger merges the integration branch into the branch of an implementer that has a conflict. They do not change the integration branch, and they do not push.                                              |
| Any other subagent                                                                             | It does not change git state. The coordinating session commits its work.                                                                                                                                                                                                                  |

- Before you open a pull request, fetch and merge `origin/main`. Forgejo can merge an earlier pull request of the same branch during a session, and the SessionStart hook compares the branch with `main` only at the start.
- Under `/implement`, take one ticket at a time: read its code, see its test fail, make the test pass, and commit. Then open the next ticket. For more than 5 tickets, suggest `/implement-spec` to the user, because it gives each ticket a context of its own.
- Under `/implement-spec`, make each implementer worktree with `scripts/worktree.sh <new branch> <integration branch>`. It starts from the current tip of the integration branch, installs `node_modules`, links `.tools` and prints the path. It does not claim the bead.
- A cloud session also has a Stop hook from the cloud environment, outside the code repository. When the tree has changes, the hook asks the session to commit and push. The table above gives the branch.
- Issues are beads (`bd`). Agents write beads in this repository, not in a separate planning repository. The SessionStart hook (`scripts/session-start.sh`, its comments give the steps) gives each session a current beads database and prints `.beads/PRIME.md`.
- Beads travel between clones through the Dolt remote: `refs/dolt/data` in the code repository on Forgejo. `sync.remote` in `.beads/config.yaml` names it. The SessionStart hook pulls the beads.
- The coordinating session runs `bd dolt push` each time it pushes its branch, and after the last bead change of the session. If Forgejo refuses the push because the remote has newer beads, run `bd dolt pull` and push again. Subagents do not push beads.
- Do not run `bd dolt push --force`: it deletes the bead changes of other clones. If `bd dolt push` fails for a different reason, tell the user that the bead changes are only in this clone.
- If `bd dolt pull` reports "no common ancestor", `bd` made the database of this clone without the Dolt remote. Ask the user before you delete `.beads/embeddeddolt`. Then run `bd bootstrap --yes`, which clones the database from Forgejo.
- `.beads/issues.jsonl` is a backup that people can read. `bd` exports it after each change (`export.interval` in `.beads/config.yaml`). Commit the export with the work, but do not import it. If a merge has a conflict in this file, run `bd export -o .beads/issues.jsonl`.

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
