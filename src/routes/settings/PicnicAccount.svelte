<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import type { PicnicStatus } from '#lib/cooklang/supermarket.ts';
	import AgentText from '#lib/components/AgentText.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import { createConfirmDialog } from '#lib/components/confirm-dialog.svelte.ts';
	import Notice from '#lib/components/Notice.svelte';
	import { api } from '#lib/ui/api.ts';
	import { inBackground } from '#lib/ui/background.ts';
	import { blockText } from '#lib/ui/basket.ts';
	import { mutate, refreshOnStatus } from '#lib/ui/mutate.ts';

	interface Props {
		status: PicnicStatus;
	}

	let { status }: Props = $props();

	const problems = $derived(
		[status.problem, status.blockedUntil && blockText('Picnic', status.blockedUntil)].filter((each) => each !== null)
	);

	const ask = createConfirmDialog();
	let email = $state('');
	let password = $state('');
	let code = $state('');
	let isSending = $state(false);

	async function didSend(json: object, failure: string, success?: string): Promise<boolean> {
		isSending = true;
		const isDone = await mutate(() => refreshOnStatus([503], () => api('/api/settings', { json })), { failure, success });
		isSending = false;
		return isDone;
	}

	async function connect() {
		if (await didSend({ action: 'connect-picnic', email, password }, 'Couldn’t sign in to Picnic')) password = '';
	}

	async function confirmCode() {
		if (await didSend({ action: 'confirm-picnic-code', code }, 'Couldn’t confirm the code', 'Picnic is connected')) code = '';
	}

	async function startAgain() {
		await didSend({ action: 'disconnect-picnic' }, 'Couldn’t stop the sign-in');
	}

	async function disconnect() {
		const isYes = await ask({
			title: 'Disconnect Picnic?',
			description: 'Sous deletes the session key of the account. To connect again, you need the password and a new code.',
			confirmLabel: 'Disconnect the account',
			agentConfirm: 'Disconnects the Picnic account of the household from Sous'
		});
		if (isYes) await didSend({ action: 'disconnect-picnic' }, 'Couldn’t disconnect Picnic', 'Picnic is disconnected');
	}

	function submit(task: () => Promise<void>, failure: string) {
		return (event: SubmitEvent) => {
			event.preventDefault();
			inBackground(task(), failure);
		};
	}
</script>

<div class="account" role="group" aria-labelledby="picnic-heading">
	<h3 id="picnic-heading">Picnic account</h3>
	{#if problems.length > 0}
		<Notice role="status" title="Problem with the Picnic connection" messages={problems} />
	{/if}
	{#if status.state === 'connected'}
		<p><AgentText>Picnic is connected for the whole household.</AgentText></p>
		<div class="actions">
			<Button
				onclick={() => {
					inBackground(disconnect(), 'Couldn’t disconnect Picnic');
				}}
				disabled={isSending}
			>
				Disconnect
			</Button>
		</div>
	{:else if status.state === 'code-sent'}
		<form onsubmit={submit(confirmCode, 'Couldn’t confirm the code')}>
			<Field>
				<FieldLabel>Picnic code</FieldLabel>
				<Input bind:value={code} required maxlength={20} inputmode="numeric" autocomplete="one-time-code" />
				<FieldDescription>Picnic sent a code by SMS to the phone of the account. Type it within 10 minutes.</FieldDescription>
			</Field>
			<div class="actions">
				<Button onclick={startAgain} disabled={isSending}>Start again</Button>
				<Button type="submit" data-variant="solid" disabled={isSending}>Confirm code</Button>
			</div>
		</form>
	{:else if status.state === 'disconnected'}
		<p class="help">
			Picnic is not connected. Sign in with the Picnic account of your household. Sous sends the email address and the password to Picnic
			and does not keep them.
		</p>
		<form onsubmit={submit(connect, 'Couldn’t sign in to Picnic')}>
			<Field>
				<FieldLabel>Picnic email address</FieldLabel>
				<Input bind:value={email} type="email" required maxlength={320} autocomplete="off" />
			</Field>
			<Field>
				<FieldLabel>Picnic password</FieldLabel>
				<Input bind:value={password} type="password" required maxlength={1000} autocomplete="off" />
			</Field>
			<div class="actions">
				<Button type="submit" data-variant="solid" disabled={isSending}>Connect Picnic</Button>
			</div>
		</form>
	{/if}
</div>

<ConfirmDialog {ask} />

<style>
	.account {
		display: grid;
		gap: 1rem;
		margin-top: 1.25rem;
		padding-top: 1.25rem;
		border-top: 1px solid var(--ui-border);
	}

	h3,
	p {
		margin: 0;
	}

	.help {
		color: var(--ui-muted-foreground);
	}

	form {
		display: grid;
		gap: 1rem;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		justify-content: flex-end;
	}
</style>
