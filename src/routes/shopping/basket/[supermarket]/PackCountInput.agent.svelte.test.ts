import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import PackCountInput from './PackCountInput.svelte';

const agent = createAgent({ allow: () => true });

test('an agent sets the pack count of the first item with a product, and an empty or a too high count goes to the nearest limit', async () => {
	const user = userEvent.setup();
	const onChange = vi.fn();
	const packs = { id: 'salt packs', productId: '1', count: 1, needsCheck: true, items: ['Salt'] };
	const { rerender } = render(PackCountInput, { item: 'Salt', packs, onChange });
	expect(
		agent
			.snapshot()
			.filter((entry) => !entry.offPage)
			.map((entry) => [entry.component, entry.label])
	).toEqual([['number-input', 'Packs for Salt']]);
	const set = await agent.act({ steps: [{ ref: 'Packs for Salt', action: 'setValue', args: [4] }] });
	expect(set.ok, set.error?.message).toBe(true);
	expect(onChange).toHaveBeenLastCalledWith('salt packs', 4);

	const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Packs for Salt', description: 'Check the pack count' });
	for (const [typed, count] of [
		['120', 99],
		['', 1]
	] as const) {
		await user.clear(input);
		if (typed) await user.type(input, typed);
		await user.tab();
		expect(onChange).toHaveBeenLastCalledWith('salt packs', count);
		expect(input.value).toBe(String(count));
	}

	const shared = { ...packs, needsCheck: false, items: ['Salt', 'Sea salt', 'Fine salt'] };
	await rerender({ item: 'Salt', packs: shared });
	expect(input.getAttribute('aria-describedby')).toBeNull();
	expect(screen.queryByText('Check the pack count')).toBeNull();
	expect(screen.getByText('Also for Sea salt, Fine salt')).toBeTruthy();
	await rerender({ item: 'Sea salt', packs: shared });
	expect(screen.getByText('Included in the packs for Salt')).toBeTruthy();
	expect(screen.queryByRole('textbox')).toBeNull();
});
