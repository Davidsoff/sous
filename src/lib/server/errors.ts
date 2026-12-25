import { GitError } from './git';
import { PathError } from './paths';

// Null for bugs, which aren't the app's own errors.
export function statusFor(error: unknown): number | null {
	if (error instanceof PathError) return 400;
	if (error instanceof GitError) return 502;
	if (error instanceof Error && 'status' in error && typeof error.status === 'number' && error.status >= 400 && error.status < 600) {
		return error.status;
	}
	return null;
}

export function messageFor(error: unknown): string {
	if (error instanceof GitError) {
		const detail =
			error.stderr
				.trim()
				.split('\n')
				.findLast((line) => line !== '') ?? error.message;
		return `Git could not finish: ${detail}`;
	}
	return errorMessage(error);
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

// The message of a TOML error has the wrong lines of the file after its first line.
export function firstLine(error: unknown): string {
	// A split with a limit of 1 always gives one string.
	const [line] = errorMessage(error).split('\n', 1) as [string];
	return line;
}
