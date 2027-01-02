# Sous

Sous is a self-hosted recipe manager for one household. It runs only in a web browser. Each recipe
is a [Cooklang](https://cooklang.org) file in a git repository, the recipe repository. The server
clones the recipe repository and writes your edits to it. It commits each change as the signed-in
user and pushes the change to the remote. [Authelia](https://www.authelia.com) (or a different
forward-auth proxy) in front of the app does the sign-in. Sous uses SvelteKit and runs as a single
pod on Kubernetes.

Sous follows the model of [Crouton](https://crouton.app), an iOS recipe app. We used a list of
Crouton features to plan Sous: recipe library, import from websites, photos and text, scaling, cook
mode with timers, meal planner, shopping list sorted by aisle, and pantry. We wrote that list from
memory, not from the Crouton documentation. Thus, it is not an accurate description of Crouton.

## Features

- **Recipe library**: Search by title, ingredient or tag. Filter by folder. Sort the list. A folder
  is a directory in the recipe repository. A recipe that you planned for this week shows its days.
- **Recipe page**: Scale the servings up or down. Show amounts in the original, metric or imperial
  units (each browser keeps its own default). Copy the Cooklang source. Add the ingredients to the
  shopping list. Delete the recipe. The page shows the parser warnings.
- **Editor**: Write or edit Cooklang with a live preview. Change the path of a recipe to rename or
  move it. Add a photo: upload a jpg, png, webp or heic file, or download a photo from a URL.
- **History**: Each saved version of a recipe from `git log`, with the author, the date and a diff.
  You can open each earlier version.
- **Cook mode**: One step at a time, with the ingredients of that step. Click a timer to start it.
  Timers continue in a tray. If the browser supports a screen wake lock, the screen stays on.
- **Import**: Import from a URL. Sous converts structured `schema.org/Recipe` JSON-LD directly. If an
  LLM is configured, Sous also imports pages without structured data, pasted text, or up to eight
  photos of a recipe. An import gives a draft that you examine in the editor. Sous saves nothing
  until you save the draft.
- **Meal plan**: One week menu at a time (`2026-W49`). Add recipes or loose items to each meal of
  a day. Move or remove planned dishes. Add the full week menu to the shopping list.
- **Shopping list**: Add recipes (with servings), a week menu, or loose items such as
  `2 kg potatoes`. Sous adds together the amounts of the same item and groups the items by aisle.
  An item shows the last day on which you need it. If you need it on more than one day, open the item
  to see the amount for each day. Check items off. Hide or remove the checked items. If the pantry has an item, the list shows the
  pantry stock next to it. If pantry subtraction is on, Sous subtracts the pantry stock from the
  items of recipes and week menus. An item that the pantry covers completely goes to the group
  "Already at home".
- **Pantry**: The food you have at home, with quantities and storage places. The pantry shows the items
  that are low and the items that expire soon.
- **Settings**: The pantry subtraction switch, the aisle list, the default units, the sync status (last sync, last error, pending
  changes) and a "Sync now" button.
- **PWA and print**: You can install Sous as a PWA. A printed recipe does not include the app's
  navigation.
- **Offline (read-only)**: A service worker keeps the app shell and approximately the last 50 recipes
  that you opened: the pages, the recipe data and the photos. A recipe that you opened also opens in cook mode. Thus, the library and cook mode continue to
  work when the Wi-Fi connection stops. The header and a banner tell you when you are offline. To
  save a change, you need a connection; Sous tells you this. The service worker never caches sign-in
  redirects or errors. Each deploy deletes the caches of the previous version.

Sous keeps all data in plain files. Thus, other Cooklang tools can use the same recipe repository,
for example the Cooklang CLI and apps that read `aisle.conf` and `pantry.conf`.

## How it works

```text
browser ──> Traefik ──forward auth──> Authelia
               │  (Remote-User, Remote-Name, Remote-Email, Remote-Groups)
               v
            Sous (SvelteKit, adapter-node)
               │  reads/writes files, runs the git CLI
               v
            /data/recipes (the working copy)           <──fetch, rebase / push──> recipe repository
```

- `src/lib/cooklang/`: Domain code that the browser and the server both use (quantities, units,
  aisle and pantry files, `.menu`, shopping lists).
- `src/lib/server/`: The Cooklang parser wrapper (around the `@cooklang/cooklang` WASM parser), the
  git wrapper, `RecipeStore` (index, writes, commits, sync), the shopping, plan and pantry services,
  the input validation of the JSON API, and the importers.
- `src/routes/`: The pages, and the JSON API under `/api/`. `/healthz` is the only route that does
  not require sign-in.

### What Sous writes in the recipe repository

| Path                                                         | What                                                                                                                     | Committed                                                                           |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `<folder>/<name>.cook`                                       | a recipe                                                                                                                 | immediately, as "Add …", "Update …", "Rename …" or "Delete …" (or your own message) |
| `<folder>/<name>.jpg` / `.jpeg` / `.png` / `.webp` / `.heic` | the photo of the recipe, next to the `.cook` file                                                                        | immediately                                                                         |
| `.shopping-list`                                             | the shopping list (Cooklang shopping-list format)                                                                        | grouped (see below)                                                                 |
| `.shopping-checked`                                          | check-offs, one line for each                                                                                            | grouped                                                                             |
| `.shopping-in-basket`                                        | the amounts that a fill put in the basket of a supermarket, one line for each                                            | grouped                                                                             |
| `config/aisle.conf`                                          | aisles, to sort the shopping list                                                                                        | grouped                                                                             |
| `config/pantry.conf`                                         | pantry stock                                                                                                             | grouped                                                                             |
| `config/sous.toml`                                           | the household settings (pantry subtraction, the supermarkets that are on, prefer organic products)                       | immediately                                                                         |
| `config/product-matches.toml`                                | the product, or the mark "never here", of each ingredient at each supermarket                                            | grouped                                                                             |
| `Plans/<YYYY-Www>.menu`                                      | the week menu of one week (`PLANS_DIR` changes the folder)                                                               | grouped                                                                             |
| `.gitattributes`                                             | the `merge=union` lines for `.shopping-checked` and `.shopping-in-basket`, so that the changes of different clones merge | at start for `.shopping-checked`, and with the first line of `.shopping-in-basket`  |

Sous commits recipe and photo changes immediately. Sous groups most edits to the data files:

1. Each edit starts the timer again.
2. When `COMMIT_DELAY_SECONDS` go by without an edit, Sous puts the grouped edits into one commit.
3. Each commit has one author. Before Sous accepts an edit from a different user, it commits the
   grouped edits of the previous user.

These actions commit immediately, together with all pending grouped edits: save the aisle list,
change the pantry subtraction setting, clear the shopping list, remove the checked items, and
delete a data file.

The commit author is the signed-in user (the name and email from the Authelia headers). The
committer is `GIT_COMMITTER_NAME` / `GIT_COMMITTER_EMAIL`. Sous commits with `--no-verify`.

### Sync

At start, Sous prepares the working copy in `RECIPES_DIR`:

- If `RECIPES_DIR` is empty and `GIT_REMOTE_URL` is set, Sous clones `GIT_REMOTE_URL` into it.
- If `RECIPES_DIR` is not a git repository yet in other conditions, Sous runs `git init`. If
  `GIT_REMOTE_URL` is set, Sous also adds the remote.
- If a crash left uncommitted edits to recipes, their photos or data files, Sous commits them as `GIT_COMMITTER_NAME`
  before the first sync. Sous does not commit other uncommitted files.

If a remote is set, Sous syncs at these times:

- `SYNC_DELAY_SECONDS` after each commit.
- Every `SYNC_INTERVAL_SECONDS`.
- When you click "Sync now".
- At shutdown (SIGTERM).

A sync does these steps:

1. Commit the pending grouped edits.
2. Run `git fetch`.
3. Run `git rebase -X theirs origin/<branch>`. If the same lines changed on the two sides, the local
   change from Sous wins. The remote version stays in the history.
4. Run `git push`.

If a commit fails, the change stays pending and Sous tries the commit again. If Sous cannot write a
file, it puts back each file of that change. If it also cannot put a file back, the sync status names
the file until the file is correct again or Sous restarts.

If the rebase fails, Sous aborts it. The header's sync indicator and the settings page show the
error. If the branch does not exist on the remote yet, Sous pushes the branch.

If `GIT_REMOTE_URL` is not set, the recipes are only in the local working copy (on the volume in
Kubernetes). Sous pushes nothing.

Sous gives git credentials to git only through environment variables or files (`GIT_TOKEN`,
`GIT_TOKEN_FILE` or an SSH key file). Credentials are never in the remote URL, the command line or `.git/config`. Do not put a
token in `GIT_REMOTE_URL`.

## Configuration

All configuration comes from environment variables. Sous reads them one time, at start
([`src/lib/server/config.ts`](src/lib/server/config.ts)). An empty value is the same as unset.
A `*_FILE` variable for a secret (`GIT_TOKEN_FILE`, `LLM_API_KEY_FILE`, `SECRETS_KEY_FILE`) names a file. Sous removes white space at the
start and at the end of the file content. If the file is missing or empty, Sous does not start.
Numbers must be 0 or more.

### Recipe repository and git

| Variable                | Default                                   | Meaning                                                                                                 |
| ----------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `RECIPES_DIR`           | `./data/recipes` (image: `/data/recipes`) | The location of the working copy. Must be empty or a git repository.                                    |
| `GIT_REMOTE_URL`        | unset                                     | The recipe repository (`https://…`, `ssh://…` or `git@host:path`). Unset: local only.                   |
| `GIT_BRANCH`            | `main`                                    | The branch to clone, commit to and push.                                                                |
| `GIT_TOKEN`             | unset                                     | The token for an HTTPS remote. Secret.                                                                  |
| `GIT_TOKEN_FILE`        | unset                                     | The path of a file with the token. Use it instead of `GIT_TOKEN`. If both are set, Sous does not start. |
| `GIT_TOKEN_USER`        | `x-access-token`                          | The username that Sous sends with `GIT_TOKEN`. The default is correct for GitHub.                       |
| `GIT_SSH_KEY_FILE`      | unset                                     | The private key file for an SSH remote. If set, Sous uses it and ignores `GIT_TOKEN_FILE`.              |
| `GIT_KNOWN_HOSTS_FILE`  | unset                                     | A pinned `known_hosts` file. If set, git does strict host key checking.                                 |
| `GIT_COMMITTER_NAME`    | `Sous`                                    | The committer name (the author is the signed-in user).                                                  |
| `GIT_COMMITTER_EMAIL`   | `sous@localhost`                          | The committer email.                                                                                    |
| `PLANS_DIR`             | `Plans`                                   | The folder for the weekly `.menu` files.                                                                |
| `COMMIT_DELAY_SECONDS`  | `20`                                      | The time without edits before Sous commits the grouped data-file edits.                                 |
| `SYNC_DELAY_SECONDS`    | `3`                                       | The time between a commit and the sync that pushes it.                                                  |
| `SYNC_INTERVAL_SECONDS` | `60`                                      | The time between two periodic syncs (pull and push). `0` stops the periodic sync.                       |

### Sign-in

| Variable               | Default                 | Meaning                                                                                                                                                                                                                                   |
| ---------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTH_MODE`            | `forward-auth`          | `forward-auth` reads the user from the proxy headers. `none` signs in all requests as the dev user (only for local development).                                                                                                          |
| `AUTH_TRUSTED_PROXIES` | unset                   | Comma-separated IP addresses or CIDR ranges that can send the user headers. Requests from all other addresses get 403. **If unset, Sous trusts the headers from all addresses** and logs a warning at start. Always set it in production. |
| `AUTH_ALLOWED_GROUPS`  | unset                   | Comma-separated groups. If set, only members of one or more of these groups can use the app (others get 403).                                                                                                                             |
| `AUTH_USER_HEADER`     | `Remote-User`           | The header with the user id. If it is missing: 401.                                                                                                                                                                                       |
| `AUTH_NAME_HEADER`     | `Remote-Name`           | The display name. If it is missing, Sous uses the user id.                                                                                                                                                                                |
| `AUTH_EMAIL_HEADER`    | `Remote-Email`          | The email. If it is missing, Sous uses `<id>@users.noreply`.                                                                                                                                                                              |
| `AUTH_GROUPS_HEADER`   | `Remote-Groups`         | Comma-separated groups.                                                                                                                                                                                                                   |
| `DEV_USER`             | `cook`                  | The user id if `AUTH_MODE=none`.                                                                                                                                                                                                          |
| `DEV_USER_NAME`        | the value of `DEV_USER` | The name if `AUTH_MODE=none`.                                                                                                                                                                                                             |
| `DEV_USER_EMAIL`       | `<DEV_USER>@localhost`  | The email if `AUTH_MODE=none`.                                                                                                                                                                                                            |

### Import and AI

| Variable                     | Default      | Meaning                                                                                                                                                                               |
| ---------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LLM_MODEL`                  | unset        | `provider:model` for AI import, for example `anthropic:claude-opus-5-5`. If this and `LLM_VISION_MODEL` are unset, only structured URL import works.                                  |
| `LLM_VISION_MODEL`           | `LLM_MODEL`  | The model for photo import, if the text model cannot read images. If only this variable is set, this model also does text import.                                                     |
| `LLM_BASE_URL`               | per provider | Replaces the API address of the provider. Required for `openai-compatible`.                                                                                                           |
| `LLM_API_KEY`                | unset        | The API key for the provider. Secret.                                                                                                                                                 |
| `LLM_API_KEY_FILE`           | unset        | The path of a file with the API key. Use it instead of `LLM_API_KEY`. If both are set, Sous does not start.                                                                           |
| `LLM_MAX_OUTPUT_TOKENS`      | `16000`      | The output limit for each model call.                                                                                                                                                 |
| `MAX_IMAGE_MB`               | `15`         | The maximum size of a recipe photo (upload or download).                                                                                                                              |
| `IMPORT_ALLOW_PRIVATE_HOSTS` | off          | `1`, `true`, `yes` or `on` lets URL import get pages from loopback and private addresses. Keep it off in a cluster: if on, each signed-in user can make the server get internal URLs. |

### Supermarkets

Picnic needs these settings. Without them, the Settings page says which one is missing, and all other functions work.
Sous keeps the Picnic session key, a random device id and the end of a Picnic block in the encrypted file `picnic.enc`
([ADR 0012](docs/adr/0012-changing-secrets-in-an-encrypted-file.md)).

| Variable           | Default | Meaning                                                                                                                                               |
| ------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SECRETS_DIR`      | unset   | The folder for the encrypted file. Sous makes the folder. If it is inside `RECIPES_DIR`, Sous does not start.                                         |
| `SECRETS_KEY`      | unset   | The encryption key: 32 random bytes in base64. Make one with `openssl rand -base64 32`. If the key has a different form, Sous does not start. Secret. |
| `SECRETS_KEY_FILE` | unset   | The path of a file with the encryption key. Use it instead of `SECRETS_KEY`. If both are set, Sous does not start.                                    |

If you change or lose the encryption key, connect Picnic again on the Settings page.

### SvelteKit and Node (adapter-node)

| Variable          | Default                | Meaning                                                                                                                                                  |
| ----------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ORIGIN`          | unset                  | The public URL, for example `https://sous.example.com`. Required behind a proxy: if it is not set, SvelteKit rejects form posts (photo import) with 403. |
| `HOST` / `PORT`   | `0.0.0.0` / `3000`     | The listen address.                                                                                                                                      |
| `BODY_SIZE_LIMIT` | `512K` (image: `128M`) | The maximum request body. A photo import sends up to 8 photos of `MAX_IMAGE_MB` each.                                                                    |

Do not set `ADDRESS_HEADER` or `XFF_DEPTH`. Sous must compare `AUTH_TRUSTED_PROXIES` with the
proxy's own address, not with an address that a client can put in a header.

## AI import: select a provider and model

AI import is optional. It uses the [Vercel AI SDK](https://ai-sdk.dev). Set `LLM_MODEL` to
`provider:model`. Sous knows these provider names
([`src/lib/server/import/llm.ts`](src/lib/server/import/llm.ts)):

| Provider                                  | Example `LLM_MODEL`            | Address                          | Key                                              |
| ----------------------------------------- | ------------------------------ | -------------------------------- | ------------------------------------------------ |
| `anthropic`                               | `anthropic:claude-opus-5-5`    | Anthropic's API                  | `LLM_API_KEY`, or `ANTHROPIC_API_KEY`            |
| `openai`                                  | `openai:<model id>`            | OpenAI's API                     | `LLM_API_KEY`, or `OPENAI_API_KEY`               |
| `google`                                  | `google:<Gemini model id>`     | Gemini API                       | `LLM_API_KEY`, or `GOOGLE_GENERATIVE_AI_API_KEY` |
| `ollama`                                  | `ollama:llama3.2`              | `http://localhost:11434/v1`      | none                                             |
| `lmstudio`                                | `lmstudio:<model id>`          | `http://localhost:1234/v1`       | none                                             |
| `openrouter`                              | `openrouter:<vendor/model>`    | `https://openrouter.ai/api/v1`   | `LLM_API_KEY`                                    |
| `mistral`                                 | `mistral:<model id>`           | `https://api.mistral.ai/v1`      | `LLM_API_KEY`                                    |
| `groq`                                    | `groq:<model id>`              | `https://api.groq.com/openai/v1` | `LLM_API_KEY`                                    |
| `deepseek`                                | `deepseek:<model id>`          | `https://api.deepseek.com/v1`    | `LLM_API_KEY`                                    |
| `openai-compatible` (or a different name) | `openai-compatible:<model id>` | `LLM_BASE_URL` (required)        | `LLM_API_KEY` if the server needs one            |

- Sous sends the text after the first `:` to the provider as the model id, with no change.
- `LLM_BASE_URL` replaces the address for all providers, also `anthropic`, `openai` and `google`.
  This is useful for a gateway. For `ollama` on a different machine, set it, for example
  `LLM_BASE_URL=http://ollama.lan:11434/v1`.
- If `LLM_BASE_URL` is set, Sous uses a provider name that is not in the table as an
  OpenAI-compatible server. If `LLM_BASE_URL` is not set, an unknown name stops the server at start
  with an error.
- The AI SDK reads the provider-specific key variables (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`,
  `GOOGLE_GENERATIVE_AI_API_KEY`) only if `LLM_API_KEY` is unset. The OpenAI-compatible providers
  use only `LLM_API_KEY`.
- `LLM_VISION_MODEL` uses the same `LLM_BASE_URL` and `LLM_API_KEY` as `LLM_MODEL`. To use two
  providers with different keys, do not set `LLM_API_KEY`. Give each provider its provider-specific
  key variable. This works for `anthropic`, `openai` and `google`.
- Photo import needs a model that accepts images. Small local models frequently do not accept
  images.
- If the answer of the model is not valid Cooklang, Sous asks the model one more time and sends the
  parser errors. Then Sous gives you the result with warnings. A model call stops after three
  minutes.

Sous sends this data to the provider: the page text (for URL imports without structured data), the
text that you paste, or your photos and note. No other data goes out from the server. The only
exception is URL import: it gets the page and the photo that you asked for.

## Authelia

Sous trusts the proxy about who is signed in. Thus, these two conditions must be true:

1. Only the proxy can connect to the app. Set `AUTH_TRUSTED_PROXIES` to the proxy addresses. In
   Kubernetes, make sure that the cluster enforces the NetworkPolicy.
2. The proxy removes all `Remote-*` headers that the client sent. Then it sets them from the answer
   of Authelia.

Use Authelia 4.38 or later, with an access control rule for the host of the app (placeholders):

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

The proxy calls the Authelia endpoint `/api/authz/forward-auth`. It copies `Remote-User`,
`Remote-Groups`, `Remote-Email` and `Remote-Name` from the response into the request. The Traefik
Middlewares that do this are in [`deploy/k8s/middleware.yaml`](deploy/k8s/middleware.yaml). If your
proxy uses different header names, set the `AUTH_*_HEADER` variables. `AUTH_ALLOWED_GROUPS` does the
group check again inside the app, if you want a second check.

`/healthz` answers without sign-in, for probes.

## Deployment

### Container image

The [`Dockerfile`](Dockerfile) builds a Node 22 image with git, openssh-client and tini. The image
runs as uid 10001 with `RECIPES_DIR=/data/recipes`, `PORT=3000` and `BODY_SIZE_LIMIT=128M`. It has
a `HEALTHCHECK` on `/healthz`.

```sh
docker build -t registry.example.com/sous:1.0.0 .
docker run --rm -p 3000:3000 -v sous-data:/data \
  -e ORIGIN=http://localhost:3000 -e AUTH_MODE=none \
  registry.example.com/sous:1.0.0
```

Mount a volume at `/data`. The app creates `/data/recipes` itself, because git refuses a work tree
that it does not own. Run one instance for each recipe repository, because a single process owns
the working copy. Give the container a grace period at shutdown: on SIGTERM, Sous commits and
pushes the pending changes before it stops.

### Kubernetes

[`deploy/k8s/`](deploy/k8s/) is a kustomization for Traefik v3 and Authelia. It contains a
Namespace, a PVC, a Deployment (one replica, `Recreate`), a Service, an Ingress, the forward-auth
Middlewares, a NetworkPolicy and a ConfigMap that kustomize generates from `config.env`. You create
the Secrets separately. Its [README](deploy/k8s/README.md) tells you which values to fill in, how to
create the Secrets, the TLS options, and the reasons for the design. Summary:

1. Build and push the image. Set the image in `deploy/k8s/kustomization.yaml`.
2. Fill in `config.env` (`ORIGIN`, `AUTH_TRUSTED_PROXIES`, `GIT_REMOTE_URL`, …).
3. Fill in the host in `ingress.yaml`.
4. Fill in the Authelia service in `middleware.yaml`.
5. Fill in the Traefik labels in `networkpolicy.yaml`.
6. Create the `sous-env` Secret with the keys `GIT_TOKEN`, `LLM_API_KEY` and `SECRETS_KEY`. The
   Deployment mounts the keys as files. For an SSH remote, also create the `sous-git-ssh` Secret.
7. Add the access control rule to Authelia.
8. Run `kubectl apply -k deploy/k8s`.
9. Run `kubectl -n sous rollout status deployment/sous`.

## Development

You need Node 22 and git.

```sh
npm ci
AUTH_MODE=none RECIPES_DIR=./data/recipes npm run dev
```

With `AUTH_MODE=none`, you are signed in as `DEV_USER`. If `GIT_REMOTE_URL` is not set, the recipes
are in a local recipe repository in `RECIPES_DIR`. To try sync, set `GIT_REMOTE_URL` to a test
repository.

To run the production build locally:

```sh
npm run build
AUTH_MODE=none RECIPES_DIR=$(mktemp -d) ORIGIN=http://localhost:3000 node build
```

The code conventions (Svelte 5 runes, `#lib/...` imports, ui-sdk components, test layout) are in
[`AGENTS.md`](AGENTS.md) and the documents that it names in "Task docs".

## Testing

```sh
npm run check                    # svelte-kit sync + svelte-check + tsc -p src/service-worker; must report 0 errors and 0 warnings
npx vitest run                   # all tests
npx vitest run --project server  # *.test.ts in Node
npx vitest run --project client  # *.svelte.test.ts in jsdom: component and agent tests
npx vitest run src/lib/ui        # one folder
npm run tools:install            # the pinned tools for two of the lints; run it one time, before the first verify
npm run verify                   # every check, the tests with coverage and the build
```

Tests that use git run with `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_NOSYSTEM=1` (set in
`vite.config.ts`). Thus, your own git configuration does not change the test results. Each page has
a component test and an agent test (`createAgent` from ui-sdk). The agent test does the main task
of the page through the accessible labels.

### Mutation testing

```sh
npm run test:mutation            # Stryker on all files
```

[Stryker](https://stryker-mutator.io) mutates the TypeScript in `src/lib`, `src/routes` and
`tooling`, and `src/hooks.server.ts`. It runs the Vitest suite against each mutant. It does not
mutate tests, test helpers, fixtures, type files, `*.svelte.ts` rune files and `src/lib/ui/kit.ts`
(see [`stryker.config.mjs`](stryker.config.mjs)). The run fails if the mutation score is less
than 95%. The run is incremental: Stryker keeps the results in `reports/stryker-incremental.json`.
It writes the HTML report to `reports/mutation/index.html`.

### CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on pushes to `main` and on pull
requests. It has four jobs:

| Job        | Steps                                                                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lint`     | `npm run format:check`, and each `lint` script in `package.json`                                                                                                                            |
| `image`    | the build of the container image, then a smoke test: `/healthz` answers, and the container runs as uid 10001                                                                                |
| `test`     | `npm run check`, the tests with coverage, and `npm run build`                                                                                                                               |
| `mutation` | mutation testing. The job caches the incremental file for each branch (if a branch has no cache, it uses the cache of `main`). It uploads the report as an artifact, also if the job fails. |

If one of the jobs fails, CI fails. The `lint`, `test` and `mutation` jobs use Node 22, and the
`image` job uses the Node version of the `Dockerfile`. The GitHub actions are versions that run on
Node 24. On a pull request, a new run cancels the run that is in progress for the same pull
request. On `main`, CI does not cancel a run.

On Forgejo, [`.forgejo/workflows/ci.yml`](.forgejo/workflows/ci.yml) runs for the same events and
has the same rule to cancel a run. Forgejo ignores `.github/workflows`, because the repository has
a `.forgejo/workflows` folder. The Forgejo workflow has these jobs:

| Job       | Steps                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------------ |
| `lint`    | `npm run format:check`, and each `lint` script in `package.json`                                             |
| `test`    | `npm run check`, the tests with coverage, and `npm run build`                                                |
| `image`   | the build of the container image, then a smoke test: `/healthz` answers, and the container runs as uid 10001 |
| `browser` | `npm run browser:check` in Chromium                                                                          |

A job on Forgejo has no Docker access. Thus the `image` job uses a local action,
[`.forgejo/actions/smoke-test-image`](.forgejo/actions/smoke-test-image/action.yml). The runner
builds the `Dockerfile`, starts the container and removes it, also after a failure. The smoke test
runs in the container. It does not check these items, which the `image` job on GitHub does check:

- **The start command.** The smoke test gives the command `node build` and the folder `/app`
  itself. It does not use the `CMD` and the `WORKDIR` of the `Dockerfile`.
- **The published port.** The smoke test calls `localhost` in the container. It does not find a
  server that refuses connections from outside the container.
- **The volume.** The container has no volume for the recipe repository. `RECIPES_DIR` keeps the
  value of the `Dockerfile`.
- **The build with BuildKit and `.dockerignore`.** The runner uses the older builder of Docker and
  sends it all the files of the checkout. Thus the job does not find a `.dockerignore` that
  excludes a necessary file.

### Dependency updates

[Renovate](https://docs.renovatebot.com) runs on Forgejo each Monday at 04:23 UTC
([`.forgejo/workflows/renovate.yml`](.forgejo/workflows/renovate.yml)). To run it at another time,
start the workflow by hand in the **Actions** tab. [`renovate.json`](renovate.json) has the
settings. Renovate opens one pull request for each group:

| Pull request             | What it updates                                                                                 |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| Update npm packages      | `package.json` and `package-lock.json`                                                          |
| Update actions           | the actions, the Node version and the container images in the workflows                         |
| Update Docker images     | the Node version in the `Dockerfile` (with only one update, the title is "Update Node.js to …") |
| Update Python lint tools | the pins in `tools/requirements.in`, and the versions and hashes in `tools/requirements.txt`    |

- Renovate does not suggest a version until 7 days after its release.
- Renovate does not merge. A person merges each pull request.
- The issue "Dependency Dashboard" lists all the packages, the open pull requests and the problems of
  the last run.
- Renovate has no GitHub token. Thus GitHub refuses some requests for release notes, and the
  dashboard shows the warning "Rate limit exceeded for api.github.com". The updates do not need a token.
- If npm cannot install a set of versions, the pull request shows an "Artifact update problem". Limit
  the version of the package that causes it with `allowedVersions` in `renovate.json`.
- Renovate does not update the tool versions in `constraints` in `renovate.json`. Change them by hand.

#### The bot account

Renovate uses a bot account on Forgejo. An administrator of Forgejo does these steps one time:

1. In **Site administration**, create a user account with the authentication source **Local**, for
   example `renovate-bot`. Then edit the account: fill in the full name, and select **Restricted
   account**. Renovate puts the full name and the email address in its commits.
2. In the settings of the code repository, add the account as a collaborator with the permission
   **Write**. Do not add it to other repositories.
3. Sign in as the bot account. In **Settings** > **Applications**, generate a token. Select the access
   **All (public, private, and limited)** and only these permissions:

   | Permission     | Access         | Reason                                                        |
   | -------------- | -------------- | ------------------------------------------------------------- |
   | `repository`   | Read and write | to push branches and to open pull requests                    |
   | `issue`        | Read and write | to write the dashboard                                        |
   | `user`         | Read           | to read the name and the email address of the bot account     |
   | `organization` | Read           | to ask if the owner of the code repository is an organization |

4. In the settings of the code repository, open **Actions** > **Secrets**. Add the token as a secret
   with the name `RENOVATE_TOKEN`.

The token cannot use the access "Specific repositories", because Forgejo permits only `repository`
and `issue` for it. The collaborator list of step 2 limits the token to the code repository.
Sources: [Renovate on Forgejo](https://docs.renovatebot.com/modules/platform/forgejo/),
[token scopes](https://forgejo.org/docs/v15.0/user/authentication/token-scope/),
[repository permissions](https://forgejo.org/docs/v15.0/user/collaboration/repo-permissions/) and
[secrets](https://forgejo.org/docs/v15.0/user/actions/basic-concepts/#secrets).
