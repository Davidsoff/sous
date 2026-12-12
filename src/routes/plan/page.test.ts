import { isRedirect } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import { currentWeek } from '#lib/ui/plan.ts';
import { load } from './+page';

describe('/plan', () => {
	it("redirects to this week's plan", async () => {
		let thrown: unknown;
		try {
			await load({} as Parameters<typeof load>[0]);
		} catch (error) {
			thrown = error;
		}
		expect(isRedirect(thrown)).toBe(true);
		expect(thrown).toMatchObject({ status: 307, location: `/plan/${currentWeek()}` });
	});
});
