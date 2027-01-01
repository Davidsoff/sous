// Usage: node scripts/bead.mjs <id>... Prints the full Markdown of each bead. bd show cuts the cells of a table and pads each line.
import { spawnSync } from 'node:child_process';

const ids = process.argv.slice(2);
if (ids.length === 0) {
	console.error('Usage: node scripts/bead.mjs <id>...');
	process.exit(2);
}

/**
@typedef {{ id: string, title: string, status: string, dependency_type: string }} Link
@typedef {{ author: string, created_at: string, text: string }} Comment
@typedef {Omit<Link, 'dependency_type'> & { issue_type: string, priority: number, labels?: string[], description?: string, design?: string, acceptance_criteria?: string, notes?: string, close_reason?: string, dependencies?: Link[], dependents?: Link[], comments?: Comment[] }} Bead
*/

/**
@param {Link[]} links
*/
const list = (links) =>
	links.map(({ id, title, status, dependency_type }) => `- ${id} (${dependency_type}, ${status}): ${title}`).join('\n');

/**
@param {Bead} bead
*/
function markdown(bead) {
	const sections = {
		Description: bead.description,
		Design: bead.design,
		'Acceptance criteria': bead.acceptance_criteria,
		Notes: bead.notes,
		'Close reason': bead.close_reason,
		'Depends on': list(bead.dependencies ?? []),
		'Needed by': list(bead.dependents ?? []),
		Comments: bead.comments?.map(({ author, created_at, text }) => `${author}, ${created_at}:\n\n${text}`).join('\n\n')
	};
	const facts = [bead.issue_type, `P${String(bead.priority)}`, bead.status, ...(bead.labels ?? [])].join(', ');
	const filled = Object.entries(sections).flatMap(([name, text]) => (text ? `## ${name}\n\n${text}` : []));
	return [`# ${bead.id}: ${bead.title}`, facts, ...filled].join('\n\n');
}

const { status, stdout, error } = spawnSync('bd', ['show', ...ids, '--json', '--include-comments', '--include-dependents'], {
	encoding: 'utf8',
	maxBuffer: 64 * 1024 * 1024,
	stdio: ['ignore', 'pipe', 'inherit']
});
if (error) throw error;
if (status !== 0) process.exit(1);

/**
@type {Bead[]}
*/
const beads = JSON.parse(stdout);
console.log(beads.map((bead) => markdown(bead)).join('\n\n'));
