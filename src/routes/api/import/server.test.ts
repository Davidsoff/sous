import { expect, it, onTestFinished, vi } from 'vitest';
import { fakeModel } from '#lib/server/import/test-model.ts';
import { call, jsonOf, refusal } from '../../test-route';
import { POST } from './+server';

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const reply = '```cooklang\n---\ntitle: Gran soup\n---\nBoil @water.\n```';
const recipePage = `<script type="application/ld+json">${JSON.stringify({
	'@type': 'Recipe',
	name: 'Soup',
	recipeIngredient: ['1 l water'],
	recipeInstructions: ['Boil the water.']
})}</script>`;

function importer() {
	return {
		fetchPage: async (url: string) => ({ url, contentType: 'text/html', body: Buffer.from(recipePage) }),
		textModel: fakeModel(reply),
		visionModel: fakeModel(reply),
		maxOutputTokens: 100
	};
}

function event(body: FormData | Uint8Array<ArrayBuffer>, models = importer()) {
	const request = new Request('http://sous.test/api/import', { method: 'POST', body });
	return { locals: { app: { config: { maxImageBytes: 4 }, importer: models } }, request };
}

function photos(count: number, note?: string, photo = jpeg) {
	const form = new FormData();
	for (let index = 0; index < count; index++) form.append('photos', new File([photo], `${String(index)}.jpg`));
	if (note !== undefined) form.append('note', note);
	return form;
}

// Without a content type, the handler reads the body as JSON.
function bytes(body: object) {
	const encoder = new TextEncoder();
	return encoder.encode(JSON.stringify(body));
}

it('refuses a photo above the limit before it reads it', async () => {
	const read = vi.spyOn(Blob.prototype, 'arrayBuffer');
	onTestFinished(() => {
		read.mockRestore();
	});
	const tooLarge = event(photos(1, undefined, new Uint8Array(5)));
	expect(await refusal(call(POST, tooLarge))).toEqual([413, '0.jpg is larger than 0.000003814697265625 MB']);
	expect(read).not.toHaveBeenCalled();
});

it.each([
	['more than 8 photos', photos(9), 'Add at most 8 photos'],
	['an address of more than 4000 characters', bytes({ url: `https://x/${'a'.repeat(4000)}` }), '"url" is longer than 4000 characters'],
	['a text of more than 200000 characters', bytes({ text: 'a'.repeat(200_001) }), '"text" is longer than 200000 characters']
])('refuses %s', async (_, body, message) => {
	const request = event(body);
	expect(await refusal(call(POST, request))).toEqual([400, message]);
});

it.each([
	[undefined, 'These photos show one recipe, in order.'],
	['  Use the big pot.  ', 'These photos show one recipe, in order. Use the big pot.'],
	['a'.repeat(2001), `These photos show one recipe, in order. ${'a'.repeat(2000)}`]
])('reads up to 8 photos with the note %#', async (note, intro) => {
	const form = photos(8, note);
	form.append('photos', 'not a file');
	const models = importer();
	expect(await jsonOf(POST, event(form, models))).toMatchObject({ title: 'Gran soup', method: 'ai' });
	const message = models.visionModel.doGenerateCalls.at(0)!.prompt.find((part) => part.role === 'user');
	const photo = expect.objectContaining({ type: 'file', mediaType: 'image/jpeg' }) as unknown;
	expect(message?.content).toEqual([{ type: 'text', text: intro }, ...Array.from({ length: 8 }, () => photo)]);
});

it('makes a draft from a web address with AI', async () => {
	const request = event(bytes({ url: 'https://x/soup', ai: true }));
	expect(await jsonOf(POST, request)).toMatchObject({ title: 'Gran soup', method: 'ai' });
});
