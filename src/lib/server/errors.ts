import { GitError } from './git';
import { PathError } from './paths';

/** The HTTP status for errors the app raises on purpose; null for bugs. */
export function statusFor(error: unknown): number | null {
	if (error instanceof PathError) return 400;
	if (error instanceof GitError) return 502;
	if (error instanceof Error && 'status' in error && typeof error.status === 'number' && error.status >= 400 && error.status < 600) {
		return error.status;
	}
	return null;
}

export function messageFor(error: unknown): string {
	if (error instanceof GitError) return `Git could not finish: ${error.stderr.trim().split('\n').pop() || error.message}`;
	return error instanceof Error ? error.message : String(error);
}
