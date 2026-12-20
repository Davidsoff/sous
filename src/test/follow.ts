import { afterEach, beforeEach } from 'vitest';

// jsdom cannot follow links, so each test of the file records the href of each clicked link in the returned list.
export function recordFollowedLinks(): string[] {
	const followed: string[] = [];
	function follow(event: MouseEvent) {
		const link = (event.target as Element).closest('a');
		if (!link) return;
		event.preventDefault();
		followed.push(link.getAttribute('href') ?? '');
	}
	beforeEach(() => {
		followed.length = 0;
		document.addEventListener('click', follow);
	});
	afterEach(() => {
		document.removeEventListener('click', follow);
	});
	return followed;
}
