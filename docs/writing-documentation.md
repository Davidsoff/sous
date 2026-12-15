# Writing documentation

Write all documentation about 80% of the way to ASD-STE100 Simplified Technical English (STE). This applies to current and future documentation: `README.md`, `CLAUDE.md`, `AGENTS.md`, `deploy/**/*.md`, other Markdown docs, and the descriptions in beads issues. Code comments follow the same rules when they are full sentences. It does not apply to UI text, commit messages or vendored files (`.claude/skills/ui-sdk/`, `node_modules/`, generated `.beads/README.md`).

"80% of the way" means: obey the core STE writing rules below. Use the STE approved words where a common word does the job. Technical names and terms (API, commit, container, repository, Cooklang, ingress) are permitted. Do not make a sentence less clear only to use an approved word.

Rules:

- **Short sentences.** Procedures: 20 words or fewer. Descriptions: 25 words or fewer. Paragraphs: 6 sentences or fewer.
- **One instruction per sentence.** In procedures, write each step as a command (imperative), for example "Set `ORIGIN` to the public URL." Use a numbered list for steps that must occur in sequence.
- **Active voice.** Write "Sous commits the change", not "the change is committed".
- **Simple verb tenses.** Use the simple present, simple past and simple future only. Do not use "-ing" forms as verbs.
- **One word, one meaning.** Use the same term for the same thing everywhere (for example, always "recipe repository", not also "recipe repo" or "data repo"). Do not use one word for two meanings.
- **Articles.** Keep "the", "a" and "this". Do not write in telegraph style.
- **No idioms, slang or vague words.** Do not use "simply", "just", "easily", "basically", "etc.", "and so on", or phrasal verbs that have a one-word alternative ("set up" → "configure", "find out" → "find").
- **Specific words.** Give numbers, units, names and conditions. Write "if `LLM_MODEL` is not set, AI import is off", not "AI import may not work".
- **Warnings and cautions.** Start with a short command that tells the reader what to do. Then give the reason. Put the warning before the step it applies to.
- **Tables and lists** are better than long paragraphs for settings, options and conditions.
