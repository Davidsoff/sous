import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogle } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { generateText, type LanguageModel } from 'ai';
import { ConfigError, type LlmConfig } from '../config';
import { parseRecipe } from '../cooklang/parse';
import { ImportError } from './errors';

/** Providers with a default address; any other OpenAI-compatible server works with `LLM_BASE_URL`. */
const COMPATIBLE_DEFAULTS: Record<string, string> = {
	ollama: 'http://localhost:11434/v1',
	openrouter: 'https://openrouter.ai/api/v1',
	mistral: 'https://api.mistral.ai/v1',
	groq: 'https://api.groq.com/openai/v1',
	deepseek: 'https://api.deepseek.com/v1',
	lmstudio: 'http://localhost:1234/v1'
};

export const PROVIDERS = ['anthropic', 'openai', 'google', 'openai-compatible', ...Object.keys(COMPATIBLE_DEFAULTS)];

export function parseModelSpec(spec: string): { provider: string; modelId: string } {
	const index = spec.indexOf(':');
	const provider = index === -1 ? '' : spec.slice(0, index).trim().toLowerCase();
	const modelId = index === -1 ? '' : spec.slice(index + 1).trim();
	if (!provider || !modelId) throw new ConfigError(`LLM model "${spec}" must look like provider:model, for example anthropic:claude-opus-5-5`);
	return { provider, modelId };
}

/** Builds the model named by `LLM_MODEL`, like `anthropic:claude-opus-5-5` or `ollama:llama3.2`. */
export function createModel(spec: string, config: LlmConfig): LanguageModel {
	const { provider, modelId } = parseModelSpec(spec);
	const apiKey = config.apiKey ?? undefined;
	const baseURL = config.baseUrl ?? undefined;
	switch (provider) {
		case 'anthropic':
			return createAnthropic({ apiKey, baseURL })(modelId);
		case 'openai':
			return createOpenAI({ apiKey, baseURL })(modelId);
		case 'google':
			return createGoogle({ apiKey, baseURL })(modelId);
		default: {
			const url = baseURL ?? COMPATIBLE_DEFAULTS[provider];
			if (!url) {
				throw new ConfigError(`Unknown LLM provider "${provider}". Use one of ${PROVIDERS.join(', ')}, or set LLM_BASE_URL for any OpenAI-compatible server.`);
			}
			return createOpenAICompatible({ name: provider, baseURL: url, apiKey }).chatModel(modelId);
		}
	}
}

export interface Models {
	text: LanguageModel | null;
	vision: LanguageModel | null;
}

export function createModels(config: LlmConfig): Models {
	const text = config.model ? createModel(config.model, config) : null;
	const vision = config.visionModel ? createModel(config.visionModel, config) : text;
	return { text, vision };
}

export const INSTRUCTIONS = `You turn recipes into Cooklang, a plain-text recipe format. Reply with only the recipe in one \`\`\`cooklang code block, nothing else.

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

export function extractCooklang(reply: string): string {
	const fenced = /```(?:cooklang|cook)?[^\n]*\n([\s\S]*?)```/i.exec(reply);
	const body = (fenced ? fenced[1] : reply).trim();
	return body ? `${body}\n` : '';
}

/** Problems that make a model's answer unusable; empty when it's fine. */
export function problems(cooklang: string): string[] {
	const parsed = parseRecipe(cooklang);
	const issues = parsed.warnings.filter((w) => /\bError\b/.test(w));
	const steps = parsed.sections.some((section) => section.content.some((c) => c.type === 'step'));
	if (parsed.ingredients.length === 0) issues.push('No ingredients are marked with @.');
	if (!steps) issues.push('There are no steps.');
	return issues;
}

export type UserContent = Array<{ type: 'text'; text: string } | { type: 'file'; data: Uint8Array; mediaType: string }>;

/** Asks a model for Cooklang, and asks once more with the parser's complaints if the first answer doesn't parse. */
export async function askForCooklang(model: LanguageModel, content: UserContent, maxOutputTokens: number, signal?: AbortSignal): Promise<{ text: string; warnings: string[] }> {
	const messages: Parameters<typeof generateText>[0]['messages'] & object = [{ role: 'user', content }];
	let text = '';
	let issues: string[] = [];
	for (let attempt = 0; attempt < 2; attempt++) {
		let reply: string;
		try {
			const result = await generateText({ model, instructions: INSTRUCTIONS, messages, maxOutputTokens, abortSignal: signal ?? AbortSignal.timeout(180_000) });
			reply = result.text;
		} catch (error) {
			throw new ImportError(`The AI model could not be reached: ${error instanceof Error ? error.message : error}`, 502);
		}
		if (reply.trim() === 'NOT_A_RECIPE') throw new ImportError('No recipe was found in that', 422);
		text = extractCooklang(reply);
		issues = problems(text);
		if (issues.length === 0) return { text, warnings: [] };
		messages.push(
			{ role: 'assistant', content: reply },
			{ role: 'user', content: `That doesn't parse as a complete Cooklang recipe:\n- ${issues.join('\n- ')}\nReply with the corrected recipe only.` }
		);
	}
	if (!text) throw new ImportError('The AI model gave an empty answer', 502);
	return { text, warnings: issues };
}
