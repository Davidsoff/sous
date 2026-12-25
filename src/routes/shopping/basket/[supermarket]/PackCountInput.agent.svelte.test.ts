import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import PackCountInput from './PackCountInput.svelte';

const agent = createAgent({ allow: () => true });

test('an agent sets the pack count, and an empty or a too high count goes to the nearest limit', async () => {
	const user = userEvent.setup();
	const onChange = vi.fn();
	render(PackCountInput, { label: 'Packs for Salt', packCount: 1, onChange });
	expect(
		agent
			.snapshot()
			.filter((entry) => !entry.offPage)
			.map((entry) => [entry.component, entry.label])
	).toEqual([['number-input', 'Packs for Salt']]);
	const set = await agent.act({ steps: [{ ref: 'Packs for Salt', action: 'setValue', args: [4] }] });
	expect(set.ok, set.error?.message).toBe(true);
	expect(onChange).toHaveBeenLastCalledWith(4);

	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Packs for Salt' });
	for (const [typed, count] of [
		['120', 99],
		['', 1]
	] as const) {
		await user.clear(input);
		if (typed) await user.type(input, typed);
		await user.tab();
		expect(onChange).toHaveBeenLastCalledWith(count);
		expect(input.value).toBe(String(count));
	}
});
