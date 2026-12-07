import type { LanguageModel } from 'ai';
import { checkImage } from '../images';
import type { ImageExtension } from '../paths';
import { parseRecipe } from '../cooklang/parse';
import { ImportError } from './errors';
import { decodeHtml, metaContent, pageText } from './html';
import { findRecipe } from './jsonld';
import { askForCooklang, type UserContent } from './llm';
import type { FetchedPage } from './safe-fetch';
import { toCooklang } from './to-cooklang';

export interface Draft {
	text: string;
	title: string | null;
	imageUrl: string | null;
	warnings: string[];
	method: 'structured' | 'ai';
}

export interface ImportDependencies {
	fetchPage: (url: string, accept: string, maxBytes: number) => Promise<FetchedPage>;
	textModel: LanguageModel | null;
	visionModel: LanguageModel | null;
	maxOutputTokens: number;
}

const MAX_PAGE = 8 * 1024 * 1024;
const MAX_PAGE_TEXT = 60_000;

function titleOf(text: string): string | null {
	return parseRecipe(text).meta.title;
}

export async function importUrl(url: string, dependencies: ImportDependencies, shouldPreferAi = false): Promise<Draft> {
	const page = await dependencies.fetchPage(url, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', MAX_PAGE);
	if (!/html|xml/iv.test(page.contentType) && page.contentType) throw new ImportError('That address is not a web page', 415);
	const html = decodeHtml(page.body, page.contentType);
	const recipe = findRecipe(html, page.url);
	if (recipe && recipe.ingredients.length > 0 && !(shouldPreferAi && dependencies.textModel)) {
		const text = toCooklang(recipe);
		return { text, title: recipe.title, imageUrl: recipe.image, warnings: [], method: 'structured' };
	}
	if (!dependencies.textModel) {
		throw new ImportError(
			'This page has no recipe data that can be read without AI. Set LLM_MODEL to import pages like this, or paste the recipe as text.'
		);
	}
	const source = recipe
		? `Structured recipe data from ${page.url}:\n${JSON.stringify(recipe, null, 1)}`
		: `Web page ${page.url}:\n${pageText(html).slice(0, MAX_PAGE_TEXT)}`;
	const { text, warnings } = await askForCooklang(
		dependencies.textModel,
		[{ type: 'text', text: `${source}\n\nUse ${page.url} as the source.` }],
		dependencies.maxOutputTokens
	);
	return { text, title: titleOf(text), imageUrl: recipe?.image ?? metaContent(html, 'og:image'), warnings, method: 'ai' };
}

export async function importText(input: string, dependencies: ImportDependencies): Promise<Draft> {
	if (!dependencies.textModel) throw new ImportError('Set LLM_MODEL to turn pasted text into a recipe', 501);
	const { text, warnings } = await askForCooklang(
		dependencies.textModel,
		[{ type: 'text', text: input.slice(0, MAX_PAGE_TEXT) }],
		dependencies.maxOutputTokens
	);
	return { text, title: titleOf(text), imageUrl: null, warnings, method: 'ai' };
}

export async function importPhotos(
	photos: { data: Uint8Array; mediaType: string }[],
	note: string | null,
	dependencies: ImportDependencies
): Promise<Draft> {
	if (!dependencies.visionModel)
		throw new ImportError('Set LLM_MODEL (or LLM_VISION_MODEL) to a model that reads images to import photos', 501);
	if (photos.length === 0) throw new ImportError('Add at least one photo', 400);
	const intro = note ? `These photos show one recipe, in order. ${note}` : 'These photos show one recipe, in order.';
	const content: UserContent = [{ type: 'text', text: intro }];
	for (const photo of photos) content.push({ type: 'file', data: photo.data, mediaType: photo.mediaType });
	const { text, warnings } = await askForCooklang(dependencies.visionModel, content, dependencies.maxOutputTokens);
	return { text, title: titleOf(text), imageUrl: null, warnings, method: 'ai' };
}

export async function downloadImage(
	url: string,
	dependencies: ImportDependencies,
	maxBytes: number
): Promise<{ data: Uint8Array; ext: ImageExtension }> {
	const page = await dependencies.fetchPage(url, 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8', maxBytes);
	const data = new Uint8Array(page.body);
	return { data, ext: checkImage(data, maxBytes) };
}

// The old name. src/lib/server/context.ts still imports it.
