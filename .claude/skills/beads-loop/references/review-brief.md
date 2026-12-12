# Review brief (template)

Copy this text into a scratch file. Fill in the parts in angle brackets. Give each reviewer the path of the file and its area.

---

Repository: /home/user (Sous). Read /home/user/CLAUDE.md first.

This is review round `<n>`. Earlier rounds are done and committed. Do not suggest again what they did:
<one line per earlier change, with the commit hash>

These items were measured or decided as not worth a change. Do not report them:
`<list>`

These decisions are open for the user. Do not file them again:
`<list>`

## Goal

Find what is still worth a change for readability, maintainability or performance, and find real bugs. <For round 3 and later: Be very strict. Expect few or no findings.> "No changes needed in `<area>`." is a good answer.

A finding must pay for itself. It must give less code, fewer places to change, a real bug risk removed, or a performance gain that you can measure on a household-sized data set (a few hundred recipes, a few years of week menus).

Do not report:

- cosmetic renames, formatting, comment text or import order
- a new abstraction for short code that occurs only two times
- performance work for code that is not on a hot path

For performance, give the cause of the cost and how often it occurs. Mark a bug as a bug.

## Rules

- Do not edit any file. Do not run a git command that changes state. You can run tests and grep.
- You can write scratch tests under `<scratchpad>/<round>/` to prove a finding.
- Give the file and line, a short code sketch of the fix, the risk (low, medium or high), the size (S, M or L) and the effect on tests.
- Say which findings touch the same files.

## Output

Give at most <6, or 4 for round 3 and later> findings, the most valuable first. Or give the single line "No changes needed in `<area>`." Write in short, plain sentences (STE style: active voice, simple present, no idioms).
