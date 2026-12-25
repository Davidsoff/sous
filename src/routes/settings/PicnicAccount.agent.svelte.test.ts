import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import { clockTime } from '#lib/ui/history.ts';
import PicnicAccount from './PicnicAccount.svelte';

const kit = vi.hoisted(() => ({ refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	vi.unstubAllGlobals();
	toast.dismiss();
});

let isApproved = true;
const agent = createAgent({ allow: (step) => !step.confirm || isApproved });

const DISCONNECTED = { state: 'disconnected', problem: null, blockedUntil: null } as const;
const CODE_SENT = { state: 'code-sent', problem: null, blockedUntil: null } as const;
const CONNECTED = { state: 'connected', problem: null, blockedUntil: null } as const;

function setup(status: Parameters<typeof render<typeof PicnicAccount>>[1]) {
	const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({}));
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	const view = render(PicnicAccount, status);
	const bodies = () => fetch.mock.calls.map(([url, init]) => [url, JSON.parse(init.body as string) as unknown]);
	return { ...view, fetch, bodies };
}

function snapshot() {
	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	return entries;
}

async function didAct(...steps: Parameters<typeof agent.act>[0]['steps']) {
	const result = await agent.act({ steps });
	return result.ok;
}

test('an agent connects Picnic with the password and the code, and never reads them back', async () => {
	const { rerender, bodies, fetch } = setup({ status: DISCONNECTED });
	expect(snapshot().map((entry) => entry.label)).toEqual(['Picnic email address', 'Picnic password', 'Connect Picnic']);
	const fill = [
		{ ref: 'Picnic email address', action: 'setValue', args: ['cook@example.com'] },
		{ ref: 'Picnic password', action: 'setValue', args: ['pass-WORD-1'] }
	];
	expect(await didAct(...fill)).toBe(true);
	expect(JSON.stringify(snapshot())).not.toContain('pass-WORD-1');

	fetch.mockResolvedValueOnce(Response.json({ message: 'Picnic does not accept this email address and password.' }, { status: 400 }));
	expect(await didAct({ ref: 'Connect Picnic', action: 'press' })).toBe(true);
	await screen.findByText('Picnic does not accept this email address and password.');
	expect(screen.getByLabelText<HTMLInputElement>('Picnic password').value).toBe('pass-WORD-1');
	expect(await didAct({ ref: 'Connect Picnic', action: 'press' })).toBe(true);
	await vi.waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
		expect(screen.getByLabelText<HTMLInputElement>('Picnic password').value).toBe('');
	});

	await rerender({ status: CODE_SENT });
	expect(snapshot().map((entry) => entry.label)).toEqual(expect.arrayContaining(['Picnic code', 'Start again', 'Confirm code']));
	expect(await didAct({ ref: 'Picnic code', action: 'setValue', args: ['482913'] })).toBe(true);
	expect(JSON.stringify(snapshot())).not.toContain('482913');
	fetch.mockResolvedValueOnce(Response.json({ message: 'Picnic does not accept this code.' }, { status: 400 }));
	expect(await didAct({ ref: 'Confirm code', action: 'press' })).toBe(true);
	await screen.findByText('Picnic does not accept this code.');
	expect(await didAct({ ref: 'Confirm code', action: 'press' })).toBe(true);
	await screen.findByText('Picnic is connected');

	const signIn = ['/api/settings', { action: 'connect-picnic', email: 'cook@example.com', password: 'pass-WORD-1' }];
	const code = ['/api/settings', { action: 'confirm-picnic-code', code: '482913' }];
	expect(bodies()).toEqual([signIn, signIn, code, code]);
});

test('an agent starts the sign-in again', async () => {
	const { bodies } = setup({ status: CODE_SENT });
	expect(await didAct({ ref: 'Start again', action: 'press' })).toBe(true);
	expect(bodies()).toEqual([['/api/settings', { action: 'disconnect-picnic' }]]);
});

test('an agent needs a person to disconnect Picnic', async () => {
	const { bodies } = setup({ status: CONNECTED });
	expect(snapshot().map((entry) => entry.label)).toEqual(['Picnic is connected for the whole household.', 'Disconnect']);
	expect(await didAct({ ref: 'Disconnect', action: 'press' })).toBe(true);
	expect(await didAct({ ref: 'Disconnect Picnic?', action: 'press', args: ['Cancel'] })).toBe(true);
	expect(await didAct({ ref: 'Disconnect', action: 'press' })).toBe(true);
	const confirm = { ref: 'Disconnect Picnic?', action: 'press', args: ['Disconnect the account'] };
	isApproved = false;
	expect(await didAct(confirm)).toBe(false);
	expect(bodies()).toEqual([]);
	isApproved = true;
	expect(await didAct(confirm)).toBe(true);
	await screen.findByText('Picnic is disconnected');
	expect(bodies()).toEqual([['/api/settings', { action: 'disconnect-picnic' }]]);
});

test('without the operator settings, only the reason shows', () => {
	setup({ status: { state: 'unavailable', problem: 'Set SECRETS_KEY_FILE on the server.', blockedUntil: null } });
	expect(screen.getByRole('status', { name: 'Problem with the Picnic connection' }).textContent).toContain('Set SECRETS_KEY_FILE');
	expect(snapshot()).toEqual([]);
});

test('after a block, Settings loads the page data again and shows until when Sous sends nothing', async () => {
	const { rerender, fetch } = setup({ status: DISCONNECTED });
	kit.refresh.mockClear();
	fetch.mockResolvedValueOnce(Response.json({ message: 'Picnic blocks Sous' }, { status: 503 }));
	await didAct(
		{ ref: 'Picnic email address', action: 'setValue', args: ['cook@example.com'] },
		{ ref: 'Picnic password', action: 'setValue', args: ['pass-WORD-1'] },
		{ ref: 'Connect Picnic', action: 'press' }
	);
	await screen.findByText('Picnic blocks Sous');
	expect(kit.refresh).toHaveBeenCalledTimes(1);
	const blockedUntil = '2026-12-25T15:00:00.000Z';
	await rerender({ status: { ...DISCONNECTED, problem: 'Connect again', blockedUntil } });
	const notice = screen.getByRole('status', { name: 'Problem with the Picnic connection' });
	expect(notice.textContent).toContain('Connect again');
	expect(notice.textContent).toContain(`until ${clockTime(blockedUntil)}.`);
});
