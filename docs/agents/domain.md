# Domain docs

This file tells the engineering skills how to use the domain documentation of Sous. Sous has one bounded context.

## Before you explore, read these

- `GLOSSARY.md` at the root of the code repository.
- `docs/adr/`: read the ADRs about the area that you will change.

If a file does not exist, continue and say nothing about it. Do not suggest that someone writes it first. The `/domain-modeling` skill (through `/grill-with-docs` and `/improve-codebase-architecture`) writes these files when a term or a decision is settled.

## File structure

```text
/
├── GLOSSARY.md
├── docs/adr/
│   └── 0001-<decision>.md
└── src/
```

## Use the words of the glossary

When your output names a domain concept, use the term from `GLOSSARY.md`. This applies to a bead title, a refactor proposal, a hypothesis and a test name. Do not use a synonym that the glossary tells you not to use. `CLAUDE.md` also fixes some terms, for example "recipe repository".

For names in code, also read "Names" in `CODING_STANDARDS.md`.

If the glossary does not have the concept, stop and think. Either the term is new to the project (choose a different one), or the glossary has a gap (note it for `/domain-modeling`).

## Show ADR conflicts

If your output goes against an ADR, say so. Do not change the decision without a note:

> _Contradicts ADR-0007 (the week menu format), but worth a new decision because…_
