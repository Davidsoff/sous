import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import ConfirmDialog from './ConfirmDialog.svelte';
import { createConfirmDialog } from './confirm-dialog.svelte';

let isApprove = false;
const agent = createAgent({ allow: (step) => !step.confirm || isApprove });

test('an agent needs a person to press the confirm button, but not to cancel', async () => {
	const ask = createConfirmDialog();
	render(ConfirmDialog, { ask });
	const question = {
		title: 'Remove Rice?',
		confirmLabel: 'Remove from pantry',
		cancelLabel: 'Keep it',
		agentConfirm: 'Removes Rice from the pantry'
	};

	const cancelled = ask(question);
	await screen.findByRole('alertdialog', { name: 'Remove Rice?' });
	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toContain('Remove Rice?');
	const cancel = await agent.act({ steps: [{ ref: 'Remove Rice?', action: 'press', args: ['Keep it'] }] });
	expect(cancel.ok, cancel.error?.message).toBe(true);
	expect(await cancelled).toBe(false);

	const confirmed = ask(question);
	await screen.findByRole('alertdialog', { name: 'Remove Rice?' });
	const press = { steps: [{ ref: 'Remove Rice?', action: 'press' as const, args: ['Remove from pantry'] }] };
	const refused = await agent.act(press);
	expect(refused.ok).toBe(false);
	expect(refused.error?.message).toMatch(/person/iv);
	expect(screen.getByRole('alertdialog')).toBeTruthy();

	isApprove = true;
	const result = await agent.act(press);
	expect(result.ok, result.error?.message).toBe(true);
	expect(await confirmed).toBe(true);
});
