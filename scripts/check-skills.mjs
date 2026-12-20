// Checks that each lint config that cannot read skills-lock.json checks only the owned skills: the folders in .agents/skills
// that skills-lock.json does not lock. cspell, markdownlint and scripts/lint-infra.sh read the lock, so they need no check.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';
import lock from '../skills-lock.json' with { type: 'json' };

const root = fileURLToPath(new URL('..', import.meta.url));
const readJson = (/** @type {string} */ file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));

const locked = new Set(Object.keys(lock.skills));
const folders = readdirSync(path.join(root, '.agents/skills'), { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => entry.name);
const skills = [...new Set([...folders, ...locked])].toSorted((a, b) => a.localeCompare(b));

/**
@type {RegExp[]}
*/
const editorconfigExcludes = readJson('.editorconfig-checker.json').Exclude.map(
	(/** @type {string} */ pattern) => new RegExp(pattern, 'v')
);
const lefthook = execFileSync(path.join(root, 'node_modules/.bin/lefthook'), ['dump', '--format', 'json'], { cwd: root, encoding: 'utf8' });
/**
@typedef {{ run?: string, glob?: string[], exclude?: string[], group?: { jobs: LefthookJob[] } }} LefthookJob
*/

// The jobs in a group run as jobs of their own.
const jobsOf = (/** @type {LefthookJob[]} */ jobs) => jobs.flatMap((job) => (job.group ? jobsOf(job.group.jobs) : [job]));
const lefthookJobs = jobsOf(JSON.parse(lefthook)['pre-commit'].jobs);

/**
@type {{ config: string, file: string, isChecked: (file: string) => boolean | Promise<boolean> }[]}
*/
const configs = [
	{
		config: '.prettierignore',
		file: 'SKILL.md',
		isChecked: isPrettierFile
	},
	{
		config: '.editorconfig-checker.json',
		file: 'SKILL.md',
		isChecked: (file) => editorconfigExcludes.every((exclude) => !exclude.test(file))
	},
	...['shellcheck', 'shfmt'].map((tool) => {
		return {
			config: `lefthook.yml (${tool})`,
			file: 'script.sh',
			isChecked: (/** @type {string} */ file) => lefthookJobs.some((job) => job.run?.includes(tool) && isLefthookFile(job, file))
		};
	})
];

/**
@param {string} file
*/
async function isPrettierFile(file) {
	const info = await prettier.getFileInfo(path.join(root, file), { ignorePath: path.join(root, '.prettierignore') });
	return !info.ignored;
}

/**
@param {LefthookJob} job
@param {string} file
*/
function isLefthookFile(job, file) {
	const isMatch = (/** @type {string} */ glob) => globToRegExp(glob).test(file);
	return (job.glob ?? ['*']).some((glob) => isMatch(glob)) && (job.exclude ?? []).every((glob) => !isMatch(glob));
}

// Lefthook matches with gobwas/glob, where "*" also matches "/".
const globParts = new Map([
	['?', '.'],
	['{', '(?:'],
	['}', ')'],
	[',', '|']
]);

/**
@param {string} glob
*/
function globToRegExp(glob) {
	const source = glob.replaceAll(/\*+|[,?\{\}]|[^*,?\{\}]+/gv, (part) => {
		const regex = part.startsWith('*') ? '.*' : globParts.get(part);
		return regex ?? part.replaceAll(/[$\(\)+.\[\\\]^\|]/gv, String.raw`\$&`);
	});
	return new RegExp(`^${source}$`, 'v');
}

const findings = [];
for (const { config, file, isChecked } of configs) {
	for (const skill of skills) {
		const isOwned = !locked.has(skill);
		if ((await isChecked(`.agents/skills/${skill}/${file}`)) !== isOwned) {
			findings.push(isOwned ? `${config} does not check the owned skill ${skill}.` : `${config} checks the locked skill ${skill}.`);
		}
	}
}

if (findings.length > 0) {
	for (const finding of findings) console.error(`check-skills: ${finding}`);
	console.error(
		'check-skills: A skill in skills-lock.json is locked. Each other folder in .agents/skills is owned. Make the config agree.'
	);
	process.exit(1);
}
console.log(
	`check-skills: ${String(configs.length)} configs agree on ${String(skills.length - locked.size)} owned and ${String(locked.size)} locked skills.`
);
