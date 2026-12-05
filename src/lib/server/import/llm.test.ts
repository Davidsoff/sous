import { describe, expect, it } from 'vitest';
import { askForCooklang, createModel, createModels, extractCooklang, parseModelSpec, problems } from './llm';
import { fakeModel } from './test-model';

const config = { model: null, visionModel: null, baseUrl: null, apiKey: 'k', maxOutputTokens: 1000 };
const good = '```cooklang\n---\ntitle: Soup\n---\nBoil @water{1%l}.\n```';

describe('models', () => {
	it('reads provider:model', () => {
		expect(parseModelSpec('Anthropic:claude-opus-5-5')).toEqual({ provider: 'anthropic', modelId: 'claude-opus-5-5' });
		expect(parseModelSpec('ollama: llama3.2:8b')).toEqual({ provider: 'ollama', modelId: 'llama3.2:8b' });
		expect(() => parseModelSpec('gpt-5')).toThrow('must look like provider:model');
		expect(() => parseModelSpec(':x')).toThrow('provider:model');
		expect(() => parseModelSpec('openai:')).toThrow('provider:model');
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
		expect(() => createModel('vllm:qwen', config)).toThrow('Unknown LLM provider "vllm"');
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
	});
});

describe('problems', () => {
	it('lists what makes a recipe unusable', () => {
		expect(problems('Boil @water.')).toEqual([]);
		expect(problems('Just text.')).toEqual(['No ingredients are marked with @.']);
		expect(problems('---\ntitle: x\n---\n')).toEqual(['No ingredients are marked with @.', 'There are no steps.']);
		expect(problems('Add @a{1%cup} and @a{=2%l}.').some((p) => /Error/.test(p))).toBe(false);
	});
});

describe('askForCooklang', () => {
	it('returns a good first answer', async () => {
		const model = fakeModel(good);
		expect(await askForCooklang(model, [{ type: 'text', text: 'soup recipe' }], 500)).toEqual({ text: '---\ntitle: Soup\n---\nBoil @water{1%l}.\n', warnings: [] });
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
	});

	it('gives up after two tries with warnings', async () => {
		const model = fakeModel('Boil water.');
		expect(await askForCooklang(model, [{ type: 'text', text: 'x' }], 500)).toEqual({ text: 'Boil water.\n', warnings: ['No ingredients are marked with @.'] });
		await expect(askForCooklang(fakeModel(' '), [{ type: 'text', text: 'x' }], 500)).rejects.toThrow('The AI model gave an empty answer');
	});

	it('explains refusals and failures', async () => {
		await expect(askForCooklang(fakeModel('NOT_A_RECIPE'), [{ type: 'text', text: 'x' }], 500)).rejects.toMatchObject({ status: 422, message: 'No recipe was found in that' });
		await expect(askForCooklang(fakeModel(new Error('quota')), [{ type: 'text', text: 'x' }], 500)).rejects.toMatchObject({
			status: 502,
			message: expect.stringContaining('The AI model could not be reached')
		});
	});
});
