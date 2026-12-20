import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogle } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { generateText, type LanguageModel } from 'ai';
import { ConfigError, type LlmConfig } from '../config';
import { parseRecipe, parserErrors } from '../cooklang/parse';
import { errorMessage } from '../errors';
import { ImportError } from './errors';

// Providers with a default address; any other OpenAI-compatible server works with `LLM_BASE_URL`.
const COMPATIBLE_DEFAULTS = new Map(
	Object.entries({
		ollama: 'http://localhost:11434/v1',
		openrouter: 'https://openrouter.ai/api/v1',
		mistral: 'https://api.mistral.ai/v1',
		groq: 'https://api.groq.com/openai/v1',
		deepseek: 'https://api.deepseek.com/v1',
		lmstudio: 'http://localhost:1234/v1'
	})
);

const PROVIDERS = ['anthropic', 'openai', 'google', 'openai-compatible', ...COMPATIBLE_DEFAULTS.keys()];

export function parseModelSpec(spec: string): { provider: string; modelId: string } {
	const [head = '', ...rest] = spec.split(':');
	const provider = head.trim().toLowerCase();
	const modelId = rest.join(':').trim();
	if (!provider || !modelId)
		throw new ConfigError(`LLM model "${spec}" must look like provider:model, for example anthropic:claude-opus-5-5`);
	return { provider, modelId };
}

export function createModel(spec: string, config: LlmConfig): LanguageModel {
	const { provider, modelId } = parseModelSpec(spec);
	const { apiKey, baseUrl } = config;
	// The providers read a missing key from their own environment variable, so leave it out.
	const settings = { ...(apiKey !== null && { apiKey }), ...(baseUrl !== null && { baseURL: baseUrl }) };
	switch (provider) {
		case 'anthropic': {
			return createAnthropic(settings)(modelId);
		}
		case 'openai': {
			return createOpenAI(settings)(modelId);
		}
		case 'google': {
			return createGoogle(settings)(modelId);
		}
		default: {
			const url = baseUrl ?? COMPATIBLE_DEFAULTS.get(provider);
			if (!url) {
				throw new ConfigError(
					`Unknown LLM provider "${provider}". Use one of ${PROVIDERS.join(', ')}, or set LLM_BASE_URL for any OpenAI-compatible server.`
				);
			}
			const compatible = createOpenAICompatible({ ...settings, name: provider, baseURL: url });
			return compatible.chatModel(modelId);
		}
	}
}

export interface Models {
	text: LanguageModel | null;
	vision: LanguageModel | null;
}

export function createModels(config: LlmConfig): Models {
	// A model that reads images reads text too, so either setting turns AI import on.
	const text = config.model ? createModel(config.model, config) : null;
	const vision = config.visionModel ? createModel(config.visionModel, config) : text;
	return { text: text ?? vision, vision };
}

const INSTRUCTIONS = `You turn recipes into Cooklang, a plain-text recipe format. Reply with only the recipe in one \`\`\`cooklang code block, nothing else.

Cooklang rules:
- Start with YAML front matter between --- lines. Use these keys when known: title, description, author, source (the URL), servings (a number), prep time, cook time (like "15 minutes"), course, cuisine, tags (a list).
- Write each step as its own paragraph, separated by a blank line. Keep the cook's wording.
- Mark every ingredient in the step where it is first used, with its amount: @flour{250%g}, @eggs{3}, @salt (no amount). Names with spaces need braces: @olive oil{2%tbsp}. Put preparation in parentheses after it: @onion{1}(finely chopped). Mark optional ingredients with a question mark: @?parsley{}.
- If the recipe lists an ingredient that no step uses, add a first step like "Get ready: @butter{50%g}, @sugar{100%g}."
- Mark cookware once: #frying pan{}, #oven{}. Mark times as timers: ~{20%minutes}, ~{1-2%hours}.
- Use == Section name == lines for parts of the recipe, like the sauce or the dough.
- Use > for tips and notes that are not steps.
- Keep the recipe's language, amounts and units. Write fractions as 1/2. Never invent ingredients or amounts.
- Never use @, #, ~, { or } except as Cooklang markup.

If the input contains no recipe, reply with exactly: NOT_A_RECIPE`;

// The body of the first ``` code block (the same as /```[^\n]*\n([\s\S]*?)```/), in linear time.
function fencedBody(reply: string): string | null {
	const open = reply.indexOf('```');
	const lineEnd = open === -1 ? -1 : reply.indexOf('\n', open);
	const close = lineEnd === -1 ? -1 : reply.indexOf('```', lineEnd);
	return close === -1 ? null : reply.slice(lineEnd + 1, close);
}

export function extractCooklang(reply: string): string {
	const body = (fencedBody(reply) ?? reply).trim();
	return body ? `${body}\n` : '';
}

export function problems(cooklang: string): string[] {
	const parsed = parseRecipe(cooklang);
	const issues = parserErrors(parsed);
	const isSteps = parsed.sections.some((section) => section.content.some((c) => c.type === 'step'));
	if (parsed.ingredients.length === 0) issues.push('No ingredients are marked with @.');
	if (!isSteps) issues.push('There are no steps.');
	return issues;
}

export type UserContent = ({ type: 'text'; text: string } | { type: 'file'; data: Uint8Array; mediaType: string })[];

export async function askForCooklang(
	model: LanguageModel,
	content: UserContent,
	maxOutputTokens: number,
	signal?: AbortSignal
): Promise<{ text: string; warnings: string[] }> {
	const messages: Parameters<typeof generateText>[0]['messages'] & object = [{ role: 'user', content }];
	for (let attempt = 1; ; attempt++) {
		const abortSignal = signal ?? AbortSignal.timeout(180_000);
		let result: Awaited<ReturnType<typeof generateText>>;
		try {
			result = await generateText({ model, instructions: INSTRUCTIONS, messages, maxOutputTokens, abortSignal });
		} catch (error) {
			throw new ImportError(`The AI model could not be reached: ${errorMessage(error)}`, 502, {
				cause: error
			});
		}
		const reply = result.text;
		if (reply.trim() === 'NOT_A_RECIPE') throw new ImportError('No recipe was found in that', 422);
		const text = extractCooklang(reply);
		const issues = problems(text);
		if (issues.length === 0) return { text, warnings: [] };
		if (attempt >= 2) {
			if (!text) throw new ImportError('The AI model gave an empty answer', 502);
			return { text, warnings: issues };
		}
		messages.push(
			{ role: 'assistant', content: reply },
			{
				role: 'user',
				content: `That doesn't parse as a complete Cooklang recipe:\n- ${issues.join('\n- ')}\nReply with the corrected recipe only.`
			}
		);
	}
}
