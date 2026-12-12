export interface CookTimer {
	id: number;
	label: string;
	total: number;
	// When it rings, in ms since the epoch; null while paused.
	endsAt: number | null;
	// Seconds left when paused.
	left: number;
}

export function startTimer(id: number, label: string, seconds: number, now: number): CookTimer {
	return { id, label, total: seconds, endsAt: now + seconds * 1000, left: seconds };
}

export function remaining(timer: CookTimer, now: number): number {
	return timer.endsAt === null ? timer.left : Math.max(0, (timer.endsAt - now) / 1000);
}

export function isDone(timer: CookTimer, now: number): boolean {
	return remaining(timer, now) <= 0;
}

export function pause(timer: CookTimer, now: number): CookTimer {
	return timer.endsAt === null ? timer : { ...timer, endsAt: null, left: remaining(timer, now) };
}

export function resume(timer: CookTimer, now: number): CookTimer {
	return timer.endsAt === null ? { ...timer, endsAt: now + timer.left * 1000 } : timer;
}

export function addTime(timer: CookTimer, seconds: number, now: number): CookTimer {
	if (timer.endsAt === null) return { ...timer, left: timer.left + seconds, total: timer.total + seconds };
	const endsAt = Math.max(timer.endsAt, now) + seconds * 1000;
	return { ...timer, endsAt, total: timer.total + seconds };
}

export function progress(timer: CookTimer, now: number): number {
	return timer.total <= 0 ? 100 : Math.min(100, Math.max(0, 100 - (remaining(timer, now) / timer.total) * 100));
}
