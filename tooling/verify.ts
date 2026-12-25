// The steps of npm run verify. Each step is a script in package.json, so a new lint:* script is a step without a change here.
interface Step {
	name: string;
	command: string;
}

type Execute = (command: string) => Promise<{ code: number; output: string }>;

const parallelSteps = 3;

function planSteps(scripts: Record<string, string>) {
	const step = (name: string): Step => {
		const command = Object.hasOwn(scripts, name) ? scripts[name] : undefined;
		if (command === undefined) throw new Error(`verify: package.json has no script named "${name}".`);
		// Two svelte-kit syncs at the same time can write the same files, so verify runs one sync before the other steps.
		return { name, command: command.replace(/^svelte-kit sync && /v, '') };
	};
	const lints = Object.keys(scripts).filter((name) => /^lint(?::|$)/v.test(name));
	// exec, because sh does not pass a signal on to its command.
	const locked = (name: string, options = '') => ({ name, command: `exec bash scripts/lock.sh ${step(name).command}${options}` });
	return {
		light: ['format:check', ...lints, 'check', 'check:strict'].map((name) => step(name)),
		// The timing tests fail on a loaded machine, so these steps run one at a time and after the light steps.
		heavy: [locked('test', ' --coverage'), locked('build')]
	};
}

// Runs every step, also after a failure. Gives the names of the steps that failed.
export async function verify(scripts: Record<string, string>, execute: Execute, print: (text: string) => void): Promise<string[]> {
	const { light, heavy } = planSteps(scripts);
	const failed: string[] = [];

	const runNext = async (steps: Iterator<Step>): Promise<void> => {
		const next = steps.next();
		if (next.done) return;
		const { name, command } = next.value;
		const start = performance.now();
		const { code, output } = await execute(command);
		const time = `${String(Math.round((performance.now() - start) / 1000))} s`;
		if (code === 0) {
			print(`ok    ${name} (${time})`);
		} else {
			failed.push(name);
			print(`\n${output}\nFAIL  ${name} (${time}, exit code ${String(code)})`);
		}
		await runNext(steps);
	};

	await runNext([{ name: 'sync', command: 'svelte-kit sync' }].values());
	const lightSteps = light.values();
	await Promise.all(Array.from({ length: parallelSteps }, async () => runNext(lightSteps)));
	print('The tests and the build wait for the lock of this machine (scripts/lock.sh).');
	await runNext(heavy.values());

	const count = 1 + light.length + heavy.length;
	print(
		failed.length === 0
			? `\nverify: all ${String(count)} steps passed.`
			: `\nverify: ${String(failed.length)} of ${String(count)} steps failed: ${failed.join(', ')}.`
	);
	return failed;
}
