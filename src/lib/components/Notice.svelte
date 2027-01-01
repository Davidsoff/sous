<script lang="ts">
	import AgentText from './AgentText.svelte';
	import Icon from './Icon.svelte';

	interface Props {
		role: 'note' | 'status' | 'alert' | 'region';
		title: string;
		messages: string[];
		tone?: 'warning' | 'error';
		// The agent snapshot lists each message.
		forAgents?: boolean;
	}

	let { role, title, messages, tone = 'warning', forAgents = false }: Props = $props();
	const id = $props.id();
</script>

{#snippet text(message: string | undefined)}
	{#if forAgents}<AgentText>{message}</AgentText>{:else}{message}{/if}
{/snippet}

<div class="notice" {role} aria-labelledby={id} data-tone={tone}>
	<Icon name="alert" />
	<div>
		<p class="title" {id}>{title}</p>
		{#if messages.length === 1}
			<p class="message">{@render text(messages[0])}</p>
		{:else}
			<ul>
				{#each messages as message, index (index)}
					<li>{@render text(message)}</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>

<style>
	.notice {
		display: flex;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
		border: 1px solid var(--sous-warning);
		border-radius: var(--sous-radius-panel);
		background: var(--sous-surface);
		overflow-wrap: anywhere;
	}

	.notice :global(svg) {
		flex: none;
		color: var(--sous-warning);
	}

	.title {
		font-weight: 700;
		color: var(--sous-warning);
	}

	.notice[data-tone='error'] {
		border-color: var(--ui-destructive);
	}

	.notice[data-tone='error'] :global(svg),
	.notice[data-tone='error'] .title {
		color: var(--ui-destructive);
	}

	.message,
	ul {
		margin: 0.25rem 0 0;
	}

	ul {
		padding-inline-start: 1.25rem;
	}
</style>
