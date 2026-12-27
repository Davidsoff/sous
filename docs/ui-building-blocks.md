# UI building blocks

This file holds the rules for Svelte and ui-sdk code, the shared components of Sous, the theme tokens and the pattern for mutations.

## Svelte

- Use runes only.
- Put `interface Props` above `let { ... }: Props = $props()`.
- Put shared state in a class, and provide the class through context.
- Key every `{#each}` by id.

## ui-sdk

- Follow the ui-sdk skill (`.agents/skills/ui-sdk/SKILL.md` and its `references/`) and `node_modules/@ui-sdk/svelte/docs/llms.txt`.
- Import each component from its own entry (`@ui-sdk/svelte/button`).
- Make every control a ui-sdk part. Use `Button`, never a bare `<button>` or `<input>`.
- Build forms with `Field` + `FieldLabel` + `Input`/`Textarea`/`Select`.
- Use `toast()` from `@ui-sdk/svelte/toast`. The layout renders `ToastHost` once.
- Before anything destructive, ask with `ConfirmDialog` (see "Shared components" below). Do not use the shared `confirm()` from `@ui-sdk/svelte/alert-dialog`. Unlike `confirm()`, `ConfirmDialog` puts `data-agent-confirm` on the confirm button. As a result, an agent needs a person to press that button, and it stays harmless when an agent opens the dialog.
- If an action is not destructive but acts outside Sous, put `data-agent-confirm` on its button, without a dialog. Only an agent then needs a person. "Fill basket" and the links to the basket do this.
- Give per-row actions their own `Menu`, with a trigger like `aria-label="Actions for Pasta"`.
- Style with `data-slot`/state attributes and the `--ui-*` tokens in `src/app.css`.
- Start global CSS with `@import "@ui-sdk/core/layer.css";`.

## Shared components

- **`AppShell`** `{ pathname, user, sync, currentWeeks, today, children }`: the header, the sync indicator, the main nav, the week rail and `<main>`. Only the root layout uses it. On a wide screen the nav is a row of text links, with a thick line below the link of the current page. On a phone the nav is a tab bar with icons at the bottom, with the thick line at the top of the current tab. In cook mode it shows only the page.
- **`WeekRail`** `{ currentWeeks, today, place }`: the current week next to the page. Only `AppShell` uses it. `railPlace(pathname)` (from `src/lib/ui/week-rail.ts`) gives its `place`:
  - `always` (the library): a column on the left on a wide screen. On a screen of 68rem or less, it is a strip of seven days with the dishes of today below it.
  - `wide` (the other pages): the column, only on a wide screen.
  - `null` (the plan page and cook mode): no week rail.

  If the app stays open until the next week, the rail gets the current weeks from `/api/plan`. A page that shows planned days reads them with `loadedWeeks().latest(data.currentWeeks)` (from `src/lib/ui/current-weeks.svelte.ts`), so it also gets these weeks. The rail does not load the root layout data again, because SvelteKit reloads the whole page after a failed load, and an open editor then loses its text. If the server does not answer, the rail says why. It tries again when the browser is online again and when the user comes back to the tab.

  The page next to the column is 730px to 1070px wide. Thus a page with columns must also work at 730px on a screen of 1100px.

- **`PageHeader`** `{ title, description?, actions?: Snippet }`: the only `<h1>` of the page. It sets `<title>` to "`<title>` · Sous". Use it on every page.
- **`EmptyState`** `{ title, description?, icon?: IconName, children?: Snippet }`: a panel with an `<h2>` for empty lists and placeholders. Put its actions in `children`.
- **`RecipeImage`** `{ src: string | null | undefined, alt, aspect? = '4 / 3', loading? = 'lazy' }`: a recipe photo (`summary.image`) or a flat gray placeholder with the pot icon. It also shows the placeholder when the photo fails to load. Pass `alt=""` when the title is next to the image. The component sets `--sous-image-aspect` from `aspect`.
- **`DayLabel`** `{ date, meaning, form? = 'day', gray? = false }`: a date as a label in the color of its day.
  - `date` is an ISO date. `form` sets the text: `day` shows "Thu", `date` shows "Thu 24" and `month` shows "Thu 24 Dec".
  - `meaning` is the first part of the text for screen readers and agents. `meaning="Planned for"` gives "Planned for Thursday 24 December".
  - `gray` shows the label without its day color, for example for a checked item or a day in the past.
  - The label takes its size from the `font-size` around it.
- **`AgentText`** `{ children }`: text that the agent snapshot lists as an entry of its own, with no actions. The label of the entry is the first 80 characters of the text. The snapshot lists only ui-sdk parts, so an agent does not see other plain text. Do not use `AgentText` for text in a link, a button, or a list item or table row with a control. The snapshot already gives that text in the label or the `row` of the control, and it lists 100 entries at most.
- **`RecipeBody`**, **`RecipeMeta`** and **`StepText`**: reuse these components for previews, history and cook mode.
  - **`RecipeBody`** `{ recipe, factor? = 1, units? = 'original' }`: ingredients + steps.
  - **`RecipeMeta`** `{ recipe, factor? = 1, showServings? = true }`: facts, source, tags, parser warnings.
  - **`StepText`** `{ pieces, timer?: Snippet }`: one step. To make timers clickable, pass `timer`.
- **`ConfirmDialog`** `{ ask }`: the alert dialog for destructive actions. Use it in this sequence:
  1. Create `const ask = createConfirmDialog()` (exported from `confirm-dialog.svelte.ts`).
  2. Render `<ConfirmDialog {ask} />` once.
  3. Call `if (!(await ask({ title, description?, confirmLabel, cancelLabel? = 'Cancel', agentConfirm })) return;`.

  `agentConfirm` is the sentence that a person approves for an agent ("Deletes the recipe Pasta"). Give the confirm button a text that is different from the text of the trigger ("Delete forever" for "Delete").

- **`BasketQuestion`** `{ supermarket, items, products?, onAnswered }`: the question "Are the products in your basket?" after a fill with web links. `products` names the products of the opened parts only. "Yes" marks the items as in basket. The review page and the shopping list use it. `onAnswered` runs after each answer.
- **`CreatableCombobox`** `{ label, placeholder, noun, options, value (bindable), query (bindable), maxlength? }`: a combobox for "pick one or type a new one". It shows the option "New `<noun>` “`<query>`”" when no option is the same as the text. A click on this option or Enter picks it. Read the result as `query.trim() || value`.
- **`DialogActions`** `{ error (bindable), confirmLabel?, action? }`: the footer of a form dialog. It shows `error` as an alert, a Cancel button and the confirm button. Without `action`, it has no confirm button. If `action` throws, the dialog stays open and the error message shows. Throw an `Error` with a plain message for a validation problem.
- **`ServingsInput`** `{ value (bindable), label?, noun? = 'servings', disabled?, placeholder?, onCommit?, class? }`: a number input for servings (1 to 100) with the "Fewer servings" and "More servings" buttons. Put it in a `Field` with a `FieldLabel`, or give it a `label`. With `noun="times"`, the buttons are "Fewer times" and "More times". `onCommit` gets the value when the edit ends. `class` goes on the input group.
- **`UnitsField`** `{ units? (bindable), label? = 'Units', description? }`: the Original, Metric and Imperial choice. It loads the choice from the browser storage and saves each change. If the browser does not keep the choice, it shows a toast.
- **`Notice`** `{ role, title, messages, tone? = 'warning', forAgents? = false }`: a panel for warnings (`tone="warning"`) or for a failure (`tone="error"`). It shows an icon, a title and one or more messages. `role` is `note`, `status`, `alert` or `region`. The title is the accessible name. With `forAgents`, each message is an `AgentText`.
- **`WeekPlanProblem`** `{ message }`: the `Notice` for a week menu that Sous cannot read. `WeekRail`, the recipe page and the plan page use it.
- **`WarningText`** `{ text, tone? = 'warning' }`: a short warning in a line of text, with an icon ("Recipe not found"). `tone="error"` makes it red ("Expired").
- **`ToastHost`** `{}`: the `OverlayHost` of ui-sdk with toasts that show an icon for their type. Only the root layout uses it.
- **`Logo`** `{ size?, wordmark? = true }`: the pot mark and the word "Sous" as text, both in the text color. The mark is decorative (`aria-hidden`). `size` is the CSS height of the mark (default `1.75rem`, or the inherited `--logo-size`). The component sets `--logo-mark-size` on the mark. The header uses it in the home link. `static/logo.svg` and `static/logo-dark.svg` are standalone copies with the text as paths. The app icon stays `src/lib/assets/favicon.svg`.
- **`Icon`** `{ name: IconName, class? }`: decorative 24px stroke icons (`aria-hidden`). The names and paths are in `icon-paths.ts`. `Icon.svelte` re-exports `IconName`. To add an icon, append a path to `icon-paths.ts`.

## Links and theme

- **Links an agent should follow**: make each one a `Button` that renders as a link: `<Button>{#snippet render({ props })}<a {...props} href="/new">New recipe</a>{/snippet}</Button>`. `createAgent` cannot see a plain `<a>`. `data-variant="solid"` on the `Button` marks the main action of the page.
- **Theme** (`src/app.css`): `src/theme.test.ts` checks the contrast of the color tokens. If you add a color token, add it to the test. These tokens are available:

  | Token                                                       | Use                                                                                                                            |
  | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
  | `--ui-*`                                                    | the ui-sdk tokens                                                                                                              |
  | `--sous-surface`                                            | the fill of panels, cards and fields                                                                                           |
  | `--sous-accent-soft`                                        | the fill of a soft highlight (the same gray as `--ui-muted`)                                                                   |
  | `--sous-success`                                            | text of a success. It is gray: also show an icon or a word                                                                     |
  | `--sous-warning`                                            | text and edge of a warning. It is the text color: also show an icon and words, or use `Notice` or `WarningText`                |
  | `--sous-day-mon` to `--sous-day-sun`                        | the fill of a day label: `mon`, `tue`, `wed`, `thu`, `fri`, `sat`, `sun`                                                       |
  | `--sous-day-mon-text` to `--sous-day-sun-text`              | the text on the fill of the same day                                                                                           |
  | `--sous-label`, `--sous-label-text`, `--sous-label-muted`   | the fill, the text and the secondary text of a label. A label stays light in the dark theme, so do not use `--ui-*` text on it |
  | `--sous-font-display`                                       | the font of headings and dish names. Always use it with a width and a weight from the next three rows                          |
  | `--sous-title-width`, `--sous-title-weight`                 | `font-stretch` (70%) and `font-weight` (800) of an `<h1>`                                                                      |
  | `--sous-heading-width`, `--sous-heading-weight`             | `font-stretch` (75%) and `font-weight` (700) of the other headings and of dish names                                           |
  | `--sous-label-weight`                                       | `font-weight` (500) of the less important text on a label. Use it with `--sous-heading-width`                                  |
  | `--sous-radius-label`, `--ui-radius`, `--sous-radius-panel` | the corners of labels (2px), controls (6px) and panels (12px). A dialog, a popup, a toast and a `Notice` are panels            |
  | `--sous-page-width`, `--sous-gutter`                        | the width of the page and the space at its sides                                                                               |
  | `--sous-tabbar-height`                                      | the height of the phone tab bar. Keep fixed or sticky UI at the bottom above it                                                |

- **Colors**: a color always means a day of the week ([ADR 0014](adr/0014-a-color-always-means-a-day.md)).
  - Use a day color only for the day that it stands for, and always show the short name of the day with it.
  - `src/app.css` is the one source of the color of a day. Set `data-day={shortDay(date)}` (from `src/lib/ui/plan.ts`) on an element. Then use `--sous-day` for the fill and `--sous-day-text` for the text on it, in that element and in the elements in it. In print, both are black on white. `DayLabel`, `PlanDay` and `WeekRail` do this.
  - Use `--ui-destructive` for the text and the edge of an error, never as a fill.
  - Use the text color for the main button, the current nav item, the progress bar and the focus ring. `--ui-primary` and `--ui-ring` hold it.
- **Shape**: do not use shadows, gradients or uppercase labels. `--ui-shadow` is a thin edge that separates a popup from the page.
- **Type**: Archivo is the only typeface. `src/routes/+layout.svelte` imports it from `@fontsource-variable/archivo`. The service worker saves the font files, so they also load offline. The global styles already make `<h1>` to `<h4>` condensed and heavy.

Phones are `(width <= 40rem)`. `data-print-hide` removes an element from print. `.visually-hidden` hides text but keeps it for screen readers.

## Page data

`src/routes/+layout.server.ts` gives each page these values:

- `data.user`: `{ name, email }`.
- `data.aiEnabled`: true when an LLM model is set.
- `data.sync`: the result of `store.syncStatus()`.
- `data.today` and `data.currentWeeks`: see the next section.

## Today and the current week

- "Today" is the date of the browser. The clock of the server can be in a different time zone. The root layout load gives the date of the server to each page as `data.today`. Read `createToday(() => data.today).date` (from `#lib/ui/today.svelte.ts`). It gives the date of the server until the page mounts, and then the date of the browser. It reads the clock again when the page data changes and when the user comes back to the tab.
- The root layout load also gives the current week to each page, as `data.currentWeeks`. SvelteKit runs this load again when the user goes to another page, after `refresh()` and after `refreshSync()`. `data.currentWeeks` holds each week that is the current week in some time zone: one week, or two weeks near a Monday. If Sous cannot read a week menu, `currentWeeks.error` says why, and `currentWeeks.weeks` is empty.
- `plannedDates(currentWeeks.weeks, today.date, path)` (from `#lib/ui/plan.ts`) gives the days of the current week on which a recipe is planned. Get `currentWeeks` from `loadedWeeks().latest(data.currentWeeks)` (see `WeekRail`). The function compares the path of the recipe.
- `createDinnerLookup(date)` (from `#lib/ui/dinner-lookup.svelte.ts`) reads the dinner servings of a date in any week from the server. `note(servings, recipeServings)` gives the line that a dialog shows for a dish that goes into that dinner. The move dialog and the dialog "Add to plan" of a recipe use it.
- The shopping view gives each date on which a shopping item is needed (`ShoppingItem.uses`, see `docs/http-api.md`). `neededOn(item, today.date)` (from `#lib/ui/shopping.ts`) gives the last one, or `null` if that date is before today. `otherDays(item)` gives the number of other days, and `useNotes(use)` gives the amounts of one day as text.

## Without a connection

`createOnline().current` (from `#lib/ui/online.svelte.ts`) is `false` while the browser is offline. If a button cannot work offline, give it `disabled`, `focusableWhenDisabled` and an `aria-describedby` that points to the reason. Show the reason in `AgentText`, so that an agent reads it too. The basket buttons do this (`fillProblem` and `reviewProblem` in `#lib/ui/basket.ts`).

## Mutations

- After a mutation, call `refresh()` from `#lib/ui/kit.ts`. Then the page data and the sync indicator in the header update.
  - If the response already holds the new page data, put it in the page and call `refreshSync()` instead. It reruns only the root layout load (`depends('sous:sync')`). The page data stays the same, and the sync indicator updates. The shopping page does this.
  - Keep the response in a writable `$derived` of a `$derived` that holds the plain value (`const serverView = $derived(data.view); let view = $derived(serverView)`). If the page reads `data.view` directly, a layout rerun resets `view`.
- To send a change, use `mutate(request, { failure, success?, successToast?, after? = refresh })` from `#lib/ui/mutate.ts`. It returns `true` or `false`. If `request` throws, it shows a toast with the `failure` title ("Couldn’t delete Pasta") and the error message as the description. Otherwise it shows the `success` toast and calls `after` with the result.
- If the status of a failed request means that the page shows old data, send it with `refreshOnStatus(statuses, request)` from `#lib/ui/mutate.ts`. It calls `refresh()` for these statuses, and the caller still gets the error. The review of a supermarket uses it when Picnic blocks Sous.
