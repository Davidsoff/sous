---
name: grilling
description: Grill the user relentlessly about a plan, decision, or idea. Use when the user wants to stress-test their thinking, or uses any 'grill' trigger phrases.
---

<!-- Upstream: github.com/mattpocock/skills, skills/productivity/grilling/SKILL.md at commit 3e16bfae7f8810fc16e49adce5e7fe0773c79762. Sous changes this skill and does not lock it in skills-lock.json. Merge upstream changes by hand. -->

Interview the user relentlessly until you reach a shared understanding. Map this as a **design tree**: every decision branches into the decisions that hang off it.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled: the questions you can ask _now_ without guessing at answers you haven't heard yet. Ask the whole frontier in one round with the `AskUserQuestion` tool, each question carrying your recommended answer. Then wait for the user's answers before the next round.

## Asking a round

`AskUserQuestion` takes 1 to 4 questions per call. A frontier of more than four spans several calls; make them back to back, and recompute the frontier only once the whole round is answered.

Fill each question like so:

- `question`: stands alone, because the user may see only the dialog. Name what is being decided and the fact that bears on it, and end with a question mark.
- `header`: the decision in 12 characters or fewer.
- `options`: 2 to 4 distinct choices, each `description` giving its trade-off. Put your recommended answer first and end its label with " (Recommended)". The tool adds an "Other" choice for a free-text answer, so open questions (a name, a number) still get your best 2 to 4 candidates.
- `multiSelect: true` only when the choices can combine.
- `preview` on options that compare concrete artifacts: a code shape, a schema, a layout.

If `AskUserQuestion` is not available, ask the round in chat instead: number each question and give your recommended answer under it.

## Between rounds

Each round the user answers reshapes the tree: settled decisions push the frontier outward and unblock questions that depended on them. An "Other" answer or a note on a choice can open branches you had not mapped. Recompute the frontier and ask the next round. A question whose answer depends on another question still open in this round belongs to a _later_ round, not this one.

Finding _facts_ is your job, never the user's. When a frontier question needs a fact from the environment (filesystem, tools, etc.), dispatch a sub-agent with a fresh context window to find it; don't ask the user for anything you could look up yourself. The _decisions_ are the user's: put each to them and wait.

The session is done when the frontier is empty: every branch of the design tree visited, nothing left silently assumed. Summarise the shared understanding, then ask with `AskUserQuestion` whether it is complete. Do not act on it until the user confirms.
