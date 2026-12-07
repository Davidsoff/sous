import { MockLanguageModelV4 } from 'ai/test';

export function fakeModel(...replies: (string | Error)[]): MockLanguageModelV4 {
	let call = 0;
	return new MockLanguageModelV4({
		doGenerate: () => {
			const reply = replies.at(Math.min(call++, replies.length - 1)) ?? '';
			if (reply instanceof Error) return Promise.reject(reply);
			return Promise.resolve({
				content: [{ type: 'text', text: reply }],
				finishReason: { unified: 'stop', raw: 'stop' },
				usage: {
					inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
					outputTokens: { total: 10, text: 10, reasoning: 0 }
				},
				warnings: []
			});
		}
	});
}
