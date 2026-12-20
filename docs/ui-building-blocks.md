# UI building blocks

This file holds the rules for Svelte and ui-sdk code, the shared components of Sous, the theme tokens and the pattern for mutations.

## Svelte

- Use runes only.
- Put `interface Props` above `let { ... }: Props = $props()`.
- Do not use module-level `$state`. Put shared state in a class, and provide the class through context.
- Key every `{#each}` by id.

## ui-sdk

- Follow the ui-sdk skill (`.agents/skills/ui-sdk/SKILL.md` and its `references/`) and `node_modules/@ui-sdk/svelte/docs/llms.txt`.
- Import each component from its own entry (`@ui-sdk/svelte/button`).
- Make every control a ui-sdk part. Use `Button`, never a bare `<button>` or `<input>`.
- Build forms with `Field` + `FieldLabel` + `Input`/`Textarea`/`Select`.
- Use `toast()` from `@ui-sdk/svelte/toast`. The layout renders `OverlayHost` once.
- Before anything destructive, ask with `ConfirmDialog` (see "Shared components" below). Do not use the shared `confirm()` from `@ui-sdk/svelte/alert-dialog`. Only `ConfirmDialog` puts `data-agent-confirm` on the confirm button. As a result, an agent needs a person to press that button, and it stays harmless when an agent opens the dialog.
- Give per-row actions their own `Menu`, with a trigger like `aria-label="Actions for Pasta"`.
- Style with `data-slot`/state attributes and the `--ui-*` tokens in `src/app.css`.
- Start global CSS with `@import "@ui-sdk/core/layer.css";`.

## Shared components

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

## Links and theme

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

## Mutations

- After a mutation, call `refresh()` from `#lib/ui/kit.ts`. Then the page data and the sync indicator in the header update.
  - If the response already holds the new page data, put it in the page and call `refreshSync()` instead. It reruns only the root layout load (`depends('sous:sync')`). The page data stays the same, and the sync indicator updates. The shopping page does this.
  - Keep the response in a writable `$derived` of a `$derived` that holds the plain value (`const serverView = $derived(data.view); let view = $derived(serverView)`). If the page reads `data.view` directly, a layout rerun resets `view`.
- To send a change, use `mutate(request, { failure, success?, successToast?, after? = refresh })` from `#lib/ui/mutate.ts`. It returns `true` or `false`. If `request` throws, it shows a toast with the `failure` title ("Couldn’t delete Pasta") and the error message as the description. Otherwise it shows the `success` toast and calls `after` with the result.
