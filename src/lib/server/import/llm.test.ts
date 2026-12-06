import { generateText } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askForCooklang, createModel, createModels, extractCooklang, parseModelSpec, problems } from './llm';
import { fakeModel } from './test-model';

const config = { model: null, visionModel: null, baseUrl: null, apiKey: 'k', maxOutputTokens: 1000 };
const good = '```cooklang\n---\ntitle: Soup\n---\nBoil @water{1%l}.\n```';

afterEach(() => vi.unstubAllGlobals());

// Sends one request through the provider and returns where it went and with which headers.
async function firstRequest(spec: string, extra = {}): Promise<{ url: string; headers: Headers }> {
	const fetch = vi.fn(async () => new Response('{}', { status: 500 }));
	vi.stubGlobal('fetch', fetch);
	await generateText({ model: createModel(spec, { ...config, ...extra }), prompt: 'x', maxRetries: 0 }).catch(() => {});
	const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
	return { url: String(url), headers: new Headers(init.headers) };
}

describe('models', () => {
	it('reads provider:model', () => {
		expect(parseModelSpec('Anthropic:claude-opus-5-5')).toEqual({ provider: 'anthropic', modelId: 'claude-opus-5-5' });
		expect(parseModelSpec('ollama: llama3.2:8b')).toEqual({ provider: 'ollama', modelId: 'llama3.2:8b' });
		expect(() => parseModelSpec('gpt-5')).toThrow('must look like provider:model');
		expect(() => parseModelSpec(':x')).toThrow('provider:model');
		expect(() => parseModelSpec('openai:')).toThrow('provider:model');
		expect(parseModelSpec(' OpenAI : gpt-5 ')).toEqual({ provider: 'openai', modelId: 'gpt-5' });
		expect(parseModelSpec('x:y')).toEqual({ provider: 'x', modelId: 'y' });
	});

	it('builds models for every provider', () => {
		const ids = (spec: string, extra = {}) => {
			const model = createModel(spec, { ...config, ...extra }) as { provider: string; modelId: string };
			return [model.provider, model.modelId];
		};
		expect(ids('anthropic:claude-opus-5-5')).toEqual(['anthropic.messages', 'claude-opus-5-5']);
		expect(ids('openai:gpt-5')[1]).toBe('gpt-5');
		expect(ids('openai:gpt-5')[0]).toMatch(/^openai\./);
		expect(ids('google:gemini-3-pro')[1]).toBe('gemini-3-pro');
		expect(ids('ollama:llama3.2')).toEqual(['ollama.chat', 'llama3.2']);
		expect(ids('openrouter:meta/llama')).toEqual(['openrouter.chat', 'meta/llama']);
		expect(ids('vllm:qwen', { baseUrl: 'http://vllm:8000/v1' })).toEqual(['vllm.chat', 'qwen']);
		expect(() => createModel('vllm:qwen', config)).toThrow(
			'Unknown LLM provider "vllm". Use one of anthropic, openai, google, openai-compatible, ollama,'
		);
	});

	it('sends the API key to the configured address', async () => {
		const anthropic = await firstRequest('anthropic:claude-opus-5-5', { baseUrl: 'https://llm.example/anthropic' });
		expect(anthropic.url).toMatch(/^https:\/\/llm\.example\/anthropic\//);
		expect(anthropic.headers.get('x-api-key')).toBe('k');
		const openai = await firstRequest('openai:gpt-5', { baseUrl: 'https://llm.example/openai' });
		expect(openai.url).toMatch(/^https:\/\/llm\.example\/openai\//);
		expect(openai.headers.get('authorization')).toBe('Bearer k');
		const google = await firstRequest('google:gemini-3-pro', { baseUrl: 'https://llm.example/google' });
		expect(google.url).toMatch(/^https:\/\/llm\.example\/google\//);
		expect(google.headers.get('x-goog-api-key')).toBe('k');
		const ollama = await firstRequest('ollama:llama3.2');
		expect(ollama.url).toBe('http://localhost:11434/v1/chat/completions');
		expect(ollama.headers.get('authorization')).toBe('Bearer k');
	});

	it('uses the text model for photos unless a vision model is set', () => {
		expect(createModels(config)).toEqual({ text: null, vision: null });
		const same = createModels({ ...config, model: 'anthropic:a' });
		expect(same.vision).toBe(same.text);
		const split = createModels({ ...config, model: 'anthropic:a', visionModel: 'openai:b' });
		expect((split.vision as { modelId: string }).modelId).toBe('b');
		expect((split.text as { modelId: string }).modelId).toBe('a');
		const visionOnly = createModels({ ...config, visionModel: 'openai:b' });
		expect((visionOnly.vision as { modelId: string }).modelId).toBe('b');
		expect(visionOnly.text).toBe(visionOnly.vision);
	});
});

describe('extractCooklang', () => {
	it('takes the code block when there is one', () => {
		expect(extractCooklang('Here:\n```cooklang\nBoil @water.\n```\nEnjoy')).toBe('Boil @water.\n');
		expect(extractCooklang('```\nBoil @water.\n```')).toBe('Boil @water.\n');
		expect(extractCooklang('  Boil @water.  ')).toBe('Boil @water.\n');
		expect(extractCooklang('  ')).toBe('');
		expect(extractCooklang('```Cooklang soup.cook\nBoil @water.\n```')).toBe('Boil @water.\n');
	});
});

describe('problems', () => {
	it('lists what makes a recipe unusable', () => {
		expect(problems('Boil @water.')).toEqual([]);
		expect(problems('Just text.')).toEqual(['No ingredients are marked with @.']);
		expect(problems('---\ntitle: x\n---\n')).toEqual(['No ingredients are marked with @.', 'There are no steps.']);
		expect(problems('Add @a{1%cup} and @a{=2%l}.').some((p) => /Error/.test(p))).toBe(false);
		expect(problems('Boil @water{1%}.')).toEqual([]);
		expect(problems('Add @&missing{1}.')).toEqual([expect.stringMatching(/^Error: Reference not found: missing/)]);
		expect(problems('> A tip.\n\nBoil @water.')).toEqual([]);
		expect(problems('> Only a note.')).toEqual(['No ingredients are marked with @.', 'There are no steps.']);
	});
});

describe('askForCooklang', () => {
	it('returns a good first answer', async () => {
		const model = fakeModel(good);
		expect(await askForCooklang(model, [{ type: 'text', text: 'soup recipe' }], 500)).toEqual({
			text: '---\ntitle: Soup\n---\nBoil @water{1%l}.\n',
			warnings: []
		});
		expect(model.doGenerateCalls).toHaveLength(1);
		const call = model.doGenerateCalls[0];
		expect(call.maxOutputTokens).toBe(500);
		expect(JSON.stringify(call.prompt)).toContain('Cooklang');
		expect(JSON.stringify(call.prompt)).toContain('soup recipe');
	});

	it('asks again when the answer does not parse', async () => {
		const model = fakeModel('Boil water.', good);
		expect((await askForCooklang(model, [{ type: 'text', text: 'x' }], 500)).warnings).toEqual([]);
		expect(model.doGenerateCalls).toHaveLength(2);
		expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('No ingredients are marked with @.');
		const twice = fakeModel('---\ntitle: x\n---\n', good);
		await askForCooklang(twice, [{ type: 'text', text: 'x' }], 500);
		expect(JSON.stringify(twice.doGenerateCalls[1].prompt)).toContain('- No ingredients are marked with @.\\n- There are no steps.');
	});

	it('passes the abort signal, or a timeout, to the model', async () => {
		const signals: Array<AbortSignal | undefined> = [];
		const model = new MockLanguageModelV4({
			doGenerate: async (options) => {
				signals.push(options.abortSignal);
				return await fakeModel(good).doGenerate(options);
			}
		});
		const controller = new AbortController();
		await askForCooklang(model, [{ type: 'text', text: 'x' }], 500, controller.signal);
		await askForCooklang(model, [{ type: 'text', text: 'x' }], 500);
		expect(signals[0]).toBe(controller.signal);
		expect(signals[1]).toBeInstanceOf(AbortSignal);
		expect(signals[1]).not.toBe(controller.signal);
	});

	it('gives up after two tries with warnings', async () => {
		const model = fakeModel('Boil water.');
		expect(await askForCooklang(model, [{ type: 'text', text: 'x' }], 500)).toEqual({
			text: 'Boil water.\n',
			warnings: ['No ingredients are marked with @.']
		});
		expect(model.doGenerateCalls).toHaveLength(2);
		await expect(askForCooklang(fakeModel(' '), [{ type: 'text', text: 'x' }], 500)).rejects.toThrow('The AI model gave an empty answer');
	});

	it('explains refusals and failures', async () => {
		await expect(askForCooklang(fakeModel('NOT_A_RECIPE\n'), [{ type: 'text', text: 'x' }], 500)).rejects.toMatchObject({
			status: 422,
			message: 'No recipe was found in that'
		});
		await expect(askForCooklang(fakeModel(new Error('quota')), [{ type: 'text', text: 'x' }], 500)).rejects.toMatchObject({
			status: 502,
			message: expect.stringContaining('The AI model could not be reached')
		});
	});
});
