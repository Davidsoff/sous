// Usage: npm run verify. Runs every check, the tests with coverage and the build, and lists each step that failed.
// It shows the output of a step only if the step failed. tooling/verify.ts plans the steps.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { constants } from 'node:os';
import packageJson from '../package.json' with { type: 'json' };
import { verify } from '../tooling/verify.ts';

/**
@type {Set<import('node:child_process').ChildProcess>}
*/
const running = new Set();

async function execute(/** @type {string} */ command) {
	const child = spawn(command, { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
	running.add(child);
	let output = '';
	for (const stream of [child.stdout, child.stderr]) {
		stream.setEncoding('utf8').on('data', (/** @type {string} */ chunk) => {
			output += chunk;
		});
	}
	const [code] = await once(child, 'close');
	running.delete(child);
	// A step that a signal stopped has no exit code.
	return { code: code ?? 1, output };
}

// A signal to this process only does not reach the steps, and a step that continues would keep the lock.
for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP'])) {
	process.on(signal, () => {
		for (const child of running) child.kill('SIGTERM');
		process.exit(128 + constants.signals[signal]);
	});
}

const failed = await verify(packageJson.scripts, execute, console.log);
process.exitCode = failed.length === 0 ? 0 : 1;
