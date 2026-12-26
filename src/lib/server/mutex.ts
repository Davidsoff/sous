async function runAfter<T>(previous: Promise<unknown>, function_: () => Promise<T>): Promise<T> {
	await previous;
	return function_();
}

async function settle(promise: Promise<unknown>): Promise<void> {
	try {
		await promise;
	} catch {
		// The caller of run() gets the error. The next task runs all the same.
	}
}

export class Mutex {
	private last: Promise<unknown> = Promise.resolve();

	run<T>(function_: () => Promise<T>): Promise<T> {
		const result = runAfter(this.last, function_);
		this.last = settle(result);
		return result;
	}
}
