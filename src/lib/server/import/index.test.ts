import { describe, expect, it } from 'vitest';
import { downloadImage, importPhotos, importText, importUrl, type ImportDependencies } from './index';
import type { FetchedPage } from './safe-fetch';
import { fakeModel } from './test-model';

const recipePage = `<html><head><meta property="og:image" content="https://x/og.jpg"><script type="application/ld+json">${JSON.stringify({
	'@type': 'Recipe',
	name: 'Soup',
	image: 'https://x/soup.jpg',
	recipeIngredient: ['1 l water'],
	recipeInstructions: ['Boil the water.']
})}</script></head></html>`;
const plainPage =
	'<html><head><meta property="og:image" content="https://x/og.jpg"></head><body><h1>Gran\'s soup</h1><p>Boil water.</p></body></html>';
const good = '```cooklang\n---\ntitle: Gran soup\n---\nBoil @water.\n```';

function dependencies(
	pages: Partial<Record<string, Partial<FetchedPage>>>,
	text = fakeModel(good),
	vision: ReturnType<typeof fakeModel> | null = text
): ImportDependencies & { asked: string[] } {
	const asked: string[] = [];
	const pagesByUrl = new Map(Object.entries(pages));
	return {
		asked,
		fetchPage: async (url, accept) => {
			asked.push(accept);
			const page = pagesByUrl.get(url);
			if (!page) throw new Error('not found');
			return { url, contentType: 'text/html', body: Buffer.from(''), ...page };
		},
		textModel: text,
		visionModel: vision,
		maxOutputTokens: 1000
	};
}

describe('importUrl', () => {
	it('uses structured data without AI', async () => {
		const d = dependencies({ 'https://x/r': { body: Buffer.from(recipePage) } });
		const draft = await importUrl('https://x/r', d);
		expect(draft).toEqual({
			text: '---\ntitle: Soup\nsource: https://x/r\n---\n\nBoil the @water{1%l}.\n',
			title: 'Soup',
			imageUrl: 'https://x/soup.jpg',
			warnings: [],
			method: 'structured'
		});
		expect(d.asked.at(0)).toMatch(/^text\/html/v);
		expect((d.textModel as ReturnType<typeof fakeModel>).doGenerateCalls).toHaveLength(0);
	});

	it('can ask AI to convert structured data', async () => {
		const d = dependencies({ 'https://x/r': { body: Buffer.from(recipePage) } });
		const draft = await importUrl('https://x/r', d, true);
		expect(draft).toMatchObject({ title: 'Gran soup', imageUrl: 'https://x/soup.jpg', method: 'ai' });
		expect(JSON.stringify((d.textModel as ReturnType<typeof fakeModel>).doGenerateCalls.at(0)?.prompt)).toContain(
			'Structured recipe data from https://x/r'
		);
	});

	it('reads pages without recipe data through AI', async () => {
		const d = dependencies({ 'https://x/p': { body: Buffer.from(plainPage) } });
		expect(await importUrl('https://x/p', d)).toEqual({
			text: '---\ntitle: Gran soup\n---\nBoil @water.\n',
			title: 'Gran soup',
			imageUrl: 'https://x/og.jpg',
			warnings: [],
			method: 'ai'
		});
		const prompt = JSON.stringify((d.textModel as ReturnType<typeof fakeModel>).doGenerateCalls.at(0)?.prompt);
		expect(prompt).toContain("Gran's soup");
		expect(prompt).toContain('Use https://x/p as the source.');
	});

	it('sends at most 60000 characters of page text', async () => {
		const d = dependencies({ 'https://x/long': { body: Buffer.from(`<p>${'a'.repeat(60_000)}TAIL</p>`) } });
		await importUrl('https://x/long', d);
		const prompt = JSON.stringify((d.textModel as ReturnType<typeof fakeModel>).doGenerateCalls.at(0)?.prompt);
		expect(prompt).toContain('a'.repeat(60_000));
		expect(prompt).not.toContain('TAIL');
	});

	it('explains what is missing', async () => {
		const withoutAi = (url: string, html: string) => dependencies({ [url]: { body: Buffer.from(html) } }, null as never, null);
		await expect(importUrl('https://x/p', withoutAi('https://x/p', plainPage))).rejects.toThrow('Set LLM_MODEL to import pages like this');
		const ldWithoutIngredients = `<script type="application/ld+json">{"@type":"Recipe","name":"x"}</script>`;
		await expect(importUrl('https://x/e', withoutAi('https://x/e', ldWithoutIngredients))).rejects.toThrow('LLM_MODEL');
		await expect(importUrl('https://x/i', dependencies({ 'https://x/i': { contentType: 'image/png' } }))).rejects.toMatchObject({
			status: 415,
			message: 'That address is not a web page'
		});
		const untyped = dependencies({ 'https://x/n': { contentType: '', body: Buffer.from(recipePage) } });
		const draft = await importUrl('https://x/n', untyped);
		expect(draft.method).toBe('structured');
	});
});

describe('importText and importPhotos', () => {
	it('turns text into a recipe', async () => {
		const model = fakeModel(good);
		expect(await importText('Boil water', dependencies({}, model))).toMatchObject({ title: 'Gran soup', method: 'ai', imageUrl: null });
		expect(JSON.stringify(model.doGenerateCalls.at(0)?.prompt)).toContain('Boil water');
		await importText(`${'b'.repeat(60_000)}TAIL`, dependencies({}, model));
		const prompt = JSON.stringify(model.doGenerateCalls.at(1)?.prompt);
		expect(prompt).toContain('b'.repeat(60_000));
		expect(prompt).not.toContain('TAIL');
		await expect(importText('x', dependencies({}, null as never, null))).rejects.toMatchObject({
			status: 501,
			message: 'Set LLM_MODEL to turn pasted text into a recipe'
		});
	});

	it('reads photos with the vision model', async () => {
		const text = fakeModel('unused');
		const vision = fakeModel(good);
		const photo = { data: new Uint8Array([0xff, 0xd8, 0xff]), mediaType: 'image/jpeg' };
		expect(await importPhotos([photo, photo], 'It serves 4.', dependencies({}, text, vision))).toMatchObject({
			title: 'Gran soup',
			method: 'ai'
		});
		expect(text.doGenerateCalls).toHaveLength(0);
		const prompt = vision.doGenerateCalls.at(0)?.prompt;
		const user = prompt?.find((m) => m.role === 'user');
		expect(JSON.stringify(user)).toContain('These photos show one recipe, in order. It serves 4.');
		expect(user?.content).toEqual([
			{ type: 'text', text: 'These photos show one recipe, in order. It serves 4.' },
			expect.objectContaining({ type: 'file', mediaType: 'image/jpeg' }),
			expect.objectContaining({ type: 'file', mediaType: 'image/jpeg' })
		]);
		await expect(importPhotos([], null, dependencies({}))).rejects.toMatchObject({ status: 400, message: 'Add at least one photo' });
		await expect(importPhotos([photo], null, dependencies({}, null as never, null))).rejects.toMatchObject({
			status: 501,
			message: 'Set LLM_MODEL (or LLM_VISION_MODEL) to a model that reads images to import photos'
		});
		await importPhotos([photo], null, dependencies({}, text, vision));
		expect(JSON.stringify(vision.doGenerateCalls.at(1)?.prompt)).toContain('in order."');
	});
});

describe('downloadImage', () => {
	it('downloads photos and checks they are photos', async () => {
		const d = dependencies({
			'https://x/a.jpg': { body: Buffer.from([0xff, 0xd8, 0xff, 1]) },
			'https://x/b.gif': { body: Buffer.from('GIF89a') }
		});
		expect(await downloadImage('https://x/a.jpg', d, 100)).toEqual({ data: new Uint8Array([0xff, 0xd8, 0xff, 1]), ext: 'jpg' });
		expect(d.asked.at(0)).toMatch(/^image\//v);
		await expect(downloadImage('https://x/b.gif', d, 100)).rejects.toMatchObject({
			status: 415,
			message: 'The photo is not a JPEG, PNG, WebP or HEIC image'
		});
	});
});
