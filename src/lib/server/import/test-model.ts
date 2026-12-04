import { MockLanguageModelV4 } from 'ai/test';

/** A fake model that answers with the given replies in turn, recording what it was asked. */
export function fakeModel(...replies: Array<string | Error>): MockLanguageModelV4 {
	let call = 0;
	return new MockLanguageModelV4({
		doGenerate: async () => {
			const reply = replies[Math.min(call++, replies.length - 1)];
			if (reply instanceof Error) throw reply;
			return {
				content: [{ type: 'text', text: reply }],
				finishReason: { unified: 'stop', raw: 'stop' },
				usage: {
					inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
					outputTokens: { total: 10, text: 10, reasoning: 0 }
				},
				warnings: []
			};
		}
	});
}
