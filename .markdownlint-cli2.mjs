// markdownlint-cli2 config. Run: markdownlint-cli2 (globs below; exits 1 on a finding).
import lock from './skills-lock.json' with { type: 'json' };

// The skills CLI installs the skills in skills-lock.json. Sous owns and checks each other skill in .agents/skills.
const lockedSkills = Object.keys(lock.skills);

export default {
	globs: [
		'README.md',
		'AGENTS.md',
		'GLOSSARY.md',
		'CODING_STANDARDS.md',
		'docs/**/*.md',
		'deploy/**/*.md',
		'.beads/PRIME.md',
		'.agents/skills/**/*.md'
	],
	ignores: [
		'node_modules/**',
		'.beads/!(PRIME.md)',
		...lockedSkills.map((skill) => `.agents/skills/${skill}/**`),
		'build/**',
		'.svelte-kit/**',
		'.tools/**'
	],
	config: {
		default: true,
		// Prettier keeps each paragraph and table row on one line (proseWrap: preserve), so lines are long by design.
		MD013: false,
		// Code blocks hold TypeScript that Prettier indents with tabs; prose must still use spaces.
		MD010: { code_blocks: false },
		// A skill (SKILL.md) gives its title as "name" in the front matter, so its body starts without a heading.
		MD041: { front_matter_title: String.raw`^\s*(name|title)\s*[:=]` }
	}
};
