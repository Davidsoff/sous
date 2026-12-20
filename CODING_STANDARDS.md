# Coding standards

This file holds the review rules of Sous. Each rule is a judgement call that no linter, type check or test can make. The code-review skill reads this file and checks the diff against each rule.

## How to use this file

- Apply every rule to the lines that the change adds or changes.
- Cite a finding by the section and the heading of its rule, for example "Tests: Test each module through its interface".
- A rule in this file wins over the smell baseline of the code-review skill.
- Also check the change against the conventions in `AGENTS.md` and its task docs that no tool enforces. Examples: specific error text, no swallowed errors, privacy, the `ConfirmDialog` wording, a `Menu` for each row, runes only.
- Do not report a convention that a tool enforces: ESLint, dependency-cruiser, knip, the type check, the coverage thresholds or Stryker. Leave those findings to the tools.

To add a rule, put it in the section for its topic. Give it a heading that says the rule as a command. Write the rule, the findings to report, the limits and the reason. Write in the STE style of `docs/writing-documentation.md`. If a tool can check the rule, add the check instead of a rule.

## Tests

### Test each module through its interface

A module is one of these:

- A folder with an `index.ts` file, for example `src/lib/server/shopping/`. `index.ts` is the interface of the module.
- Any other source file in `src/`. Its exports are its interface.

Test each module through its interface. The tests of a folder module also cover the files inside the folder. For example, `shopping/index.test.ts` covers `items.ts`, `needs.ts` and `build.ts`, so these files need no test file of their own.

Report a change that adds or changes the behaviour of a module when no test checks that behaviour through the interface. A file inside a folder module without a test file of its own is correct.

The reason: tests at the interface stay true when the module changes inside. The coverage thresholds and the Stryker score still apply to the files inside the folder, so the tests at the interface must reach them.

### Give each new test a mutant kill or coverage of its own

A test must kill a Stryker mutant or cover a statement, branch or function that no kept test of its module does. To check a new case of a behaviour that a test already checks, add a row to the table of that test.

Report a new test that kills no new mutant and covers no new statement, branch or function. These tests are correct:

- An agent test (`*.agent.svelte.test.ts`). It checks the agent labels, and coverage cannot see them.
- A server-render test (`*.ssr.test.ts`) of markup that must be in the server HTML, for example the shared address in `src/routes/import/page.ssr.test.ts`. Coverage measures only the client build of a Svelte file.
- A test of a module that coverage and Stryker do not measure, for example `src/manifest.test.ts` (static files).

The weekly redundancy report (`npm run report:redundancy`) finds the tests that break this rule after the merge. The review finds them before the merge. Merge or delete each test that the report or the review finds.

The reason: the maintainer wants the smallest test suite, with one test for each branch if possible. A test that adds no kill and no coverage makes the suite slower and each change more expensive.

### Cover a branch with a test, do not delete it

To cover a branch or a fallback, write a test that runs it. Do not delete the branch only to reach the coverage thresholds.

Report a change that deletes a branch or a fallback, for example an `else`, a `??` default or a guard that throws. The deletion is correct when the change shows that no input the types allow can reach the branch. A type cast, a `!` assertion or an `any` type does not show this.

A lookup on a plain object by a string key can find the members of `Object.prototype`, for example `constructor` and `toString`. Thus a fallback after this lookup is reachable. Keep the fallback, and test it with one of these names.

The reason: a deleted branch that an input can reach is a bug that no test finds. In the sous-r0u work, a change deleted a fallback in `src/lib/cooklang/units.ts` to reach 100% coverage. After that, `units.ts` threw for the units `toString` and `constructor`. Only the final code review found the bug.

## Names

### Use the glossary terms in names

`GLOSSARY.md` gives one term for each domain concept, and the words to avoid for it. When a name in code stands for a domain concept, use the glossary term. This applies to the names of variables, functions, types, files and tests. These examples come from the shopping list:

| Concept       | Use                                | Avoid                |
| ------------- | ---------------------------------- | -------------------- |
| Shopping item | `ShoppingItem`, `shoppingItems`    | `row`, `need`        |
| Aisle         | `aisle`, `moveToAisle`             | `category`           |
| Loose item    | `addLooseItems`, `removeLooseItem` | `freeItem`, `manual` |

Report a new or renamed name that uses an avoid word of the glossary for its concept. An avoid word is correct when it does not stand for that concept, for example `row` for a row of an HTML table.

Keep a name that an outside format or API sets. Examples are the fields of the Cooklang parser, the props of ui-sdk components and the field names of the HTTP API. A rename of an HTTP API field breaks the clients.

The reason: one term for one concept lets a reader or an agent find all the code for the concept with one search.

## Comments

### Write a comment only where the code cannot say it

Do not write JSDoc blocks on app code. Write a short `//` comment only where the code cannot say it. A comment has two lines or fewer.

Report a new JSDoc block on app code, a comment that repeats what the code says, and a comment of more than two lines.

A comment that gives a reason, a limit or a link to an outside source is correct. The reason of an ESLint disable comment is a different rule, and ESLint checks it.

The reason: the code is the source of truth for what it does. A comment that repeats the code goes out of date when the code changes.
