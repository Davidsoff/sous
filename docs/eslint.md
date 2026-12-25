# ESLint decisions

This file tells you how to fix the ESLint errors for which Sous made its own decision. For most of the other changed rules, a comment in `eslint.config.js` gives the reason.

## A promise that you do not await (`@typescript-eslint/no-floating-promises`)

The rule has `ignoreVoid: false`, so `void task()` is an error too. Use one of these:

- `await` the promise.
- In a component or a page, call `inBackground(task(), failure)` from `#lib/ui/background.ts`. If the task fails, it shows an error toast with the `failure` title ("Couldn’t delete Pasta").
- Write `void task().catch(handler)` with a handler that reports the error.
- If the function catches all of its errors, write a disable comment that names where the errors go.

## An `&` in a `v`-flag character class (`no-useless-escape`, `regexp/no-useless-escape`)

Write `\u{26}`, for example `/[^\s\u{26}]/v`. All the checks accept it.

- A lone `&` needs an escape, because TypeScript reports error TS1508 for it in most positions.
- The core `no-useless-escape` allows `\&` for this reason.
- `regexp/no-useless-escape` is on and reports `\&`. It is off only for `src/lib/v-flag-regex.test.ts`, which tests that escape.

## An export from `shopping-view.ts` (`no-restricted-syntax`)

`src/lib/cooklang/shopping-view.ts` exports types only. Put a value in a different file.

## A named export of a `.svelte` file

typescript-eslint cannot read the named exports of `.svelte` files. Put the export in a `.ts` or `.svelte.ts` file, and import it from there. For this reason, `createConfirmDialog` is in `confirm-dialog.svelte.ts` and the icon paths are in `icon-paths.ts`.
