# Sous

Sous is a self-hosted, web-only recipe manager for one household. Recipes are
[Cooklang](https://cooklang.org) files in a git repository: the server clones that repository, writes
your edits to it, commits each change as the signed-in person and pushes it back. Sign-in is handled
by [Authelia](https://www.authelia.com) (or another forward-auth proxy) in front of the app. It is
built with SvelteKit and is meant to run as a single pod on Kubernetes.

It is modelled on [Crouton](https://crouton.app), an iOS recipe app. The Crouton feature list used
to plan Sous (recipe library, import from websites, photos and text, scaling, cook mode with timers,
meal planner, shopping list sorted by aisle, pantry) was reconstructed from memory, not from
Crouton's documentation, so don't read it as an accurate description of Crouton.

## Features

- **Recipe library**: search by title, ingredient or tag; filter by folder; sort. Folders are
  directories in the repository.
- **Recipe page**: scale servings up and down, show amounts in the original, metric or imperial
  units (the default is a per-browser setting), copy the Cooklang source, add the ingredients to the
  shopping list, delete. Parser warnings are shown on the page.
- **Editor**: write or edit Cooklang with a live preview; rename or move a recipe by changing its
  path; add a photo (jpg, png, webp or heic upload, or download from a URL).
- **History**: every saved version of a recipe from `git log`, with author, date and a diff, and a
  view of any earlier version.
- **Cook mode**: one step at a time with that step's ingredients, clickable timers that keep
  running in a tray, and a screen wake lock where the browser supports it.
- **Import**: from a URL (structured `schema.org/Recipe` JSON-LD is converted directly), and, when an
  LLM is configured, from pages without structured data, pasted text or up to eight photos of a
  recipe. An import is a draft you check in the editor; nothing is saved until you save it.
- **Meal plan**: a week at a time (`2026-W49`), recipes or plain ingredients per day and meal,
  move or remove meals, add the whole week to the shopping list.
- **Shopping list**: add recipes (with servings), a week's plan or free-text items like
  `2 kg potatoes`; amounts are combined and grouped by aisle; check items off, hide or remove
  checked items. Pantry stock is shown next to items you already have.
- **Pantry**: what is at home, with quantities, sections, and what is running low or about to
  expire.
- **Settings**: the aisle list, default units, sync status (last sync, last error, pending
  changes) and a "Sync now" button.
- Installable as a PWA; recipes print without the app's navigation.
- **Offline (read-only)**: a service worker keeps the app shell and the last ~50 recipes you opened
  (pages, recipe data and photos), so the library and cook mode keep working when the Wi-Fi drops.
  The header and a banner say when you're offline; saving needs a connection and says so. Sign-in
  redirects and errors are never cached, and each deploy clears the previous version's caches.

Everything is stored as plain files, so the same repository works with other Cooklang tools
(the Cooklang CLI, apps that read `aisle.conf` and `pantry.conf`).

## How it works

```
browser ──> Traefik ──forward auth──> Authelia
               │  (Remote-User, Remote-Name, Remote-Email, Remote-Groups)
               v
            Sous (SvelteKit, adapter-node)
               │  reads/writes files, runs the git CLI
               v
            /data/recipes (a clone of your recipe repo) <──pull --rebase / push──> git remote
```

- `src/lib/cooklang/`: domain code shared by browser and server (quantities, units, aisle and pantry
  files, `.menu`, shopping lists).
- `src/lib/server/`: the Cooklang parser wrapper (the `@cooklang/cooklang` WASM parser), the git
  wrapper, `RecipeStore` (index, writes, commits, sync), the shopping, plan and pantry services,
  the JSON API's input validation and the importers.
- `src/routes/`: pages and the JSON API under `/api/`. `/healthz` is the only route that does not
  require sign-in.

### What Sous writes in the recipe repository

| Path | What | Committed |
| --- | --- | --- |
| `<folder>/<name>.cook` | a recipe | right away, as "Add …", "Update …", "Rename …" or "Delete …" (or your own message) |
| `<folder>/<name>.jpg` / `.png` / `.webp` | the recipe's photo, next to the `.cook` file | right away |
| `.shopping-list` | the shopping list (Cooklang shopping-list format) | grouped, see below |
| `.shopping-checked` | checked-off items, append-only | grouped |
| `config/aisle.conf` | aisles, used to sort the shopping list | grouped |
| `config/pantry.conf` | pantry stock | grouped |
| `Plans/<YYYY-Www>.menu` | one week's meal plan (`PLANS_DIR` changes the folder) | grouped |
| `.gitattributes` | adds `.shopping-checked merge=union` once, so check-offs from several devices merge | on first start |

Recipe and photo changes are committed immediately. Most edits to the other data files are
grouped: each edit restarts a timer, and after `COMMIT_DELAY_SECONDS` without edits they go into
one commit, attributed to the person who made the last edit. Saving the aisle list, clearing the
shopping list, removing checked items and deleting a data file commit right away (together with
anything still pending).

The commit author is the signed-in user (name and email from Authelia's headers); the committer is
`GIT_COMMITTER_NAME` / `GIT_COMMITTER_EMAIL`. Commits are made with `--no-verify`.

### Sync

On start, Sous clones `GIT_REMOTE_URL` into `RECIPES_DIR` if that directory is empty, or runs
`git init` and adds the remote if it is not a repository yet. With a remote, it:

- syncs `SYNC_DELAY_SECONDS` after each commit, every `SYNC_INTERVAL_SECONDS`, when you press
  "Sync now", and on shutdown (SIGTERM);
- syncs by committing pending grouped edits, `git fetch`, `git rebase -X theirs origin/<branch>`
  (when the same lines changed on both sides, Sous's local change wins; the remote version stays in
  history), then `git push`. If the rebase still fails it is aborted and the error is shown in the
  header's sync indicator and on the settings page;
- pushes the branch if it doesn't exist on the remote yet.

Without `GIT_REMOTE_URL` the recipes live only in the local repository (on the volume in
Kubernetes) and nothing is pushed.

Git credentials reach git only through environment variables (`GIT_TOKEN` or an SSH key file),
never in the remote URL, the command line or `.git/config`. Don't put a token in `GIT_REMOTE_URL`.

## Configuration

All configuration is environment variables, read once at start
([`src/lib/server/config.ts`](src/lib/server/config.ts)). Empty values count as unset. Numbers must
be 0 or more.

### Recipe repository and git

| Variable | Default | Meaning |
| --- | --- | --- |
| `RECIPES_DIR` | `./data/recipes` (image: `/data/recipes`) | Where the working copy lives. Must be empty or a git repository. |
| `GIT_REMOTE_URL` | unset | The recipe repository (`https://…`, `ssh://…` or `git@host:path`). Unset: local only. |
| `GIT_BRANCH` | `main` | Branch to clone, commit to and push. |
| `GIT_TOKEN` | unset | Token for an HTTPS remote. Secret. |
| `GIT_TOKEN_USER` | `x-access-token` | Username sent with `GIT_TOKEN` (the default suits GitHub). |
| `GIT_SSH_KEY_FILE` | unset | Private key file for an SSH remote. Takes precedence over `GIT_TOKEN`. |
| `GIT_KNOWN_HOSTS_FILE` | unset | A pinned `known_hosts` file; turns on strict host key checking. |
| `GIT_COMMITTER_NAME` | `Sous` | Committer name (the author is the signed-in user). |
| `GIT_COMMITTER_EMAIL` | `sous@localhost` | Committer email. |
| `PLANS_DIR` | `Plans` | Folder for weekly `.menu` files. |
| `COMMIT_DELAY_SECONDS` | `20` | Quiet time before grouped data-file edits are committed. |
| `SYNC_DELAY_SECONDS` | `3` | Delay between a commit and the sync that pushes it. |
| `SYNC_INTERVAL_SECONDS` | `60` | How often to pull and push. `0` turns periodic sync off. |

### Sign-in

| Variable | Default | Meaning |
| --- | --- | --- |
| `AUTH_MODE` | `forward-auth` | `forward-auth` reads the user from proxy headers; `none` signs everyone in as the dev user (local development only). |
| `AUTH_TRUSTED_PROXIES` | unset | Comma-separated IP addresses or CIDR ranges allowed to send the user headers. Requests from anywhere else get 403. **Unset means headers are trusted from any address** and the server logs a warning at startup; always set it in production. |
| `AUTH_ALLOWED_GROUPS` | unset | Comma-separated groups; when set, only members of at least one may use the app (403 otherwise). |
| `AUTH_USER_HEADER` | `Remote-User` | Header with the user id. Missing: 401. |
| `AUTH_NAME_HEADER` | `Remote-Name` | Display name (falls back to the user id). |
| `AUTH_EMAIL_HEADER` | `Remote-Email` | Email (falls back to `<id>@users.noreply`). |
| `AUTH_GROUPS_HEADER` | `Remote-Groups` | Comma-separated groups. |
| `DEV_USER` | `cook` | User id when `AUTH_MODE=none`. |
| `DEV_USER_NAME` | the value of `DEV_USER` | Name when `AUTH_MODE=none`. |
| `DEV_USER_EMAIL` | `<DEV_USER>@localhost` | Email when `AUTH_MODE=none`. |

### Import and AI

| Variable | Default | Meaning |
| --- | --- | --- |
| `LLM_MODEL` | unset | `provider:model` for AI import, e.g. `anthropic:claude-opus-5-5`. Unset (and no `LLM_VISION_MODEL`): only structured URL import works. |
| `LLM_VISION_MODEL` | `LLM_MODEL` | Model for photo import, if the text model can't read images. Set alone, it handles text import too. |
| `LLM_BASE_URL` | per provider | Overrides the provider's API address. Required for `openai-compatible`. |
| `LLM_API_KEY` | unset | API key for the provider. Secret. |
| `LLM_MAX_OUTPUT_TOKENS` | `16000` | Output limit per model call. |
| `MAX_IMAGE_MB` | `15` | Largest recipe photo, uploaded or downloaded. |
| `IMPORT_ALLOW_PRIVATE_HOSTS` | off | `1`, `true`, `yes` or `on` lets URL import fetch from loopback and private addresses. Leave off in a cluster: it lets anyone signed in make the server fetch internal URLs. |

### SvelteKit and Node (adapter-node)

| Variable | Default | Meaning |
| --- | --- | --- |
| `ORIGIN` | unset | The public URL, e.g. `https://sous.example.com`. Required behind a proxy: without it SvelteKit rejects form posts (photo import) with 403. |
| `HOST` / `PORT` | `0.0.0.0` / `3000` | Listen address. |
| `BODY_SIZE_LIMIT` | `512K` (image: `128M`) | Largest request body. A photo import sends up to 8 photos of `MAX_IMAGE_MB` each. |

Don't set `ADDRESS_HEADER` or `XFF_DEPTH`: `AUTH_TRUSTED_PROXIES` has to be checked against the
proxy's own address, not one a client can put in a header.

## AI import: choosing a provider and model

AI import goes through the [Vercel AI SDK](https://ai-sdk.dev) and is optional. Set `LLM_MODEL` to
`provider:model`. The provider names Sous understands
([`src/lib/server/import/llm.ts`](src/lib/server/import/llm.ts)):

| Provider | Example `LLM_MODEL` | Address | Key |
| --- | --- | --- | --- |
| `anthropic` | `anthropic:claude-opus-5-5` | Anthropic's API | `LLM_API_KEY`, or `ANTHROPIC_API_KEY` |
| `openai` | `openai:<model id>` | OpenAI's API | `LLM_API_KEY`, or `OPENAI_API_KEY` |
| `google` | `google:<Gemini model id>` | Gemini API | `LLM_API_KEY`, or `GOOGLE_GENERATIVE_AI_API_KEY` |
| `ollama` | `ollama:llama3.2` | `http://localhost:11434/v1` | none |
| `lmstudio` | `lmstudio:<model id>` | `http://localhost:1234/v1` | none |
| `openrouter` | `openrouter:<vendor/model>` | `https://openrouter.ai/api/v1` | `LLM_API_KEY` |
| `mistral` | `mistral:<model id>` | `https://api.mistral.ai/v1` | `LLM_API_KEY` |
| `groq` | `groq:<model id>` | `https://api.groq.com/openai/v1` | `LLM_API_KEY` |
| `deepseek` | `deepseek:<model id>` | `https://api.deepseek.com/v1` | `LLM_API_KEY` |
| `openai-compatible` (or any other name) | `openai-compatible:<model id>` | `LLM_BASE_URL` (required) | `LLM_API_KEY` if the server needs one |

- Everything after the first `:` is passed to the provider as the model id unchanged.
- `LLM_BASE_URL` replaces the address for every provider, including `anthropic`, `openai` and
  `google` (useful for a gateway). For `ollama` on another machine, set it, e.g.
  `LLM_BASE_URL=http://ollama.lan:11434/v1`. With `LLM_BASE_URL` set, any provider name that isn't
  in the list is treated as an OpenAI-compatible server; without it, an unknown name stops the
  server at start with an error.
- The provider-specific key variables (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`,
  `GOOGLE_GENERATIVE_AI_API_KEY`) are read by the AI SDK itself and only when `LLM_API_KEY` is unset.
  The OpenAI-compatible providers only use `LLM_API_KEY`.
- `LLM_VISION_MODEL` uses the same `LLM_BASE_URL` and `LLM_API_KEY` as `LLM_MODEL`. To use two
  providers with different keys, leave `LLM_API_KEY` unset and give each its provider-specific key
  variable (works for `anthropic`, `openai` and `google`).
- Photo import needs a model that accepts images. Small local models often don't.
- If the model's answer doesn't parse as Cooklang, Sous asks it once more with the parser's
  complaints, then hands you the result with warnings. A call times out after three minutes.

What is sent to the provider: the page text (for URL imports without structured data), the text you
paste, or your photos and note. Nothing else leaves the server, apart from URL import fetching the
page and photo you asked for.

## Authelia

Sous trusts whoever the proxy says is signed in, so two things must hold:

1. Only the proxy can reach the app: set `AUTH_TRUSTED_PROXIES` to the proxy's addresses and, in
   Kubernetes, enforce the NetworkPolicy.
2. The proxy strips any `Remote-*` headers the client sent and sets them from Authelia's answer.

Authelia 4.38 or later, with an access control rule for the app's host (placeholders):

```yaml
session:
  cookies:
    - domain: example.com
      authelia_url: https://auth.example.com
access_control:
  rules:
    - domain: sous.example.com
      policy: two_factor
      subject: ['group:household']
```

The proxy calls Authelia's `/api/authz/forward-auth` endpoint and copies `Remote-User`,
`Remote-Groups`, `Remote-Email` and `Remote-Name` from its response into the request. The Traefik
Middlewares that do this are in [`deploy/k8s/middleware.yaml`](deploy/k8s/middleware.yaml). If your
proxy uses other header names, set the `AUTH_*_HEADER` variables. `AUTH_ALLOWED_GROUPS` repeats the
group check inside the app, if you want one.

`/healthz` answers without sign-in, for probes.

## Deployment

### Container image

The [`Dockerfile`](Dockerfile) builds a Node 22 image with git, openssh-client and tini. It runs as
uid 10001 with `RECIPES_DIR=/data/recipes`, `PORT=3000` and `BODY_SIZE_LIMIT=128M`, and has a
`HEALTHCHECK` on `/healthz`.

```sh
docker build -t registry.example.com/sous:1.0.0 .
docker run --rm -p 3000:3000 -v sous-data:/data \
  -e ORIGIN=http://localhost:3000 -e AUTH_MODE=none \
  registry.example.com/sous:1.0.0
```

Mount a volume at `/data`; the app creates `/data/recipes` itself (git refuses a work tree it
doesn't own). Run one instance per repository: a single process owns the working copy. On SIGTERM
it commits and pushes pending changes before exiting, so give it a grace period.

### Kubernetes

[`deploy/k8s/`](deploy/k8s/) is a kustomization for Traefik v3 and Authelia: Namespace, PVC,
Deployment (one replica, `Recreate`), Service, Ingress, the forward-auth Middlewares, a
NetworkPolicy and a ConfigMap generated from `config.env`. Secrets are created separately. Its
[README](deploy/k8s/README.md) lists what to fill in, how to create the Secrets, TLS options and
why it is shaped the way it is. In short:

1. Build and push the image; set it in `deploy/k8s/kustomization.yaml`.
2. Fill in `config.env` (`ORIGIN`, `AUTH_TRUSTED_PROXIES`, `GIT_REMOTE_URL`, …), the host in
   `ingress.yaml`, Authelia's service in `middleware.yaml` and Traefik's labels in
   `networkpolicy.yaml`.
3. Create the `sous-env` Secret (`GIT_TOKEN`, `LLM_API_KEY`) and, for an SSH remote,
   `sous-git-ssh`.
4. Add the access control rule to Authelia.
5. `kubectl apply -k deploy/k8s` and `kubectl -n sous rollout status deployment/sous`.

## Development

Needs Node 22 and git.

```sh
npm ci
AUTH_MODE=none RECIPES_DIR=./data/recipes npm run dev
```

With `AUTH_MODE=none` you are signed in as `DEV_USER`. Without `GIT_REMOTE_URL` the recipes are a
local repository in `RECIPES_DIR`; point `GIT_REMOTE_URL` at a scratch repository to try sync.

Run the production build locally:

```sh
npm run build
AUTH_MODE=none RECIPES_DIR=$(mktemp -d) ORIGIN=http://localhost:3000 node build
```

Code conventions (Svelte 5 runes, `#lib/...` imports, ui-sdk components, test layout) are in
[`CLAUDE.md`](CLAUDE.md).

## Testing

```sh
npm run check                    # svelte-kit sync + svelte-check; must report 0 errors and 0 warnings
npx vitest run                   # all tests
npx vitest run --project server  # *.test.ts in Node
npx vitest run --project client  # *.svelte.test.ts in jsdom: component and agent tests
npx vitest run src/lib/ui        # one folder
```

Tests that touch git run with `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_NOSYSTEM=1` (set in
`vite.config.ts`), so your own git config doesn't leak in. Pages have a component test and an agent
test (`createAgent` from ui-sdk) that drives the main task through accessible labels.

### Mutation testing

```sh
npm run test:mutation            # stryker run
```

[Stryker](https://stryker-mutator.io) mutates `src/lib/**/*.ts` (not tests, types, `*.svelte.ts`
rune files and a few wiring and test-helper files; see [`stryker.config.mjs`](stryker.config.mjs))
and runs the Vitest suite against each mutant. The run fails below a mutation score of 80%. It is
incremental: results are kept in `reports/stryker-incremental.json`, and the HTML report is written
to `reports/mutation/index.html`.

### CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on pushes to `main` and on pull
requests: `npm run check`, the tests with coverage and `npm run build` in one job, and mutation
testing in another (with the incremental file cached per branch and the report uploaded as an
artifact). Either job failing fails CI.
