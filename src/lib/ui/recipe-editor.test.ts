import { afterEach, describe, expect, it, vi } from 'vitest';
import { LONG, expectLinear } from '../../test/linear';
import {
	cleanFolder,
	DRAFT_KEY,
	draftText,
	errorField,
	frontMatterTitle,
	isSaveShortcut,
	joinPath,
	megabytes,
	photoUrl,
	readDraft,
	rejectionMessage,
	renamedNotice,
	savePhoto,
	saveRequest,
	setFrontMatterTitle,
	splitPath
} from './recipe-editor';

const resize = vi.hoisted(() => {
	return {
		resizeImage: vi.fn(async (file: Blob) => new Blob([file], { type: file.type === 'image/heic' ? '' : 'image/jpeg' }))
	};
});
vi.mock('./resize', () => resize);
afterEach(() => vi.unstubAllGlobals());

const storage = (value: string | null) => ({ getItem: (key: string) => (key === DRAFT_KEY ? value : null) });
const draftFrom = (value: unknown) => readDraft(storage(JSON.stringify(value)));

describe('readDraft', () => {
	it('reads the draft the import page left in session storage', () => {
		expect(DRAFT_KEY).toBe('sous:import-draft');
		const draft = {
			text: 'Boil @water{}.',
			title: '  Tea ',
			imageUrl: 'https://example.com/tea.jpg',
			warnings: ['No servings', 3],
			method: 'ai'
		};
		expect(draftFrom(draft)).toEqual({
			text: 'Boil @water{}.',
			title: 'Tea',
			imageUrl: 'https://example.com/tea.jpg',
			warnings: ['No servings']
		});
	});

	it('fills in what the draft leaves out', () => {
		expect(draftFrom({ text: 'x', title: '  ', imageUrl: '', warnings: 'no' })).toEqual({
			text: 'x',
			title: null,
			imageUrl: null,
			warnings: []
		});
		expect(draftFrom({ text: '', title: 5, imageUrl: 7 })).toEqual({
			text: '',
			title: null,
			imageUrl: null,
			warnings: []
		});
	});

	it('returns null without storage, a draft or readable JSON with text', () => {
		expect(readDraft(undefined)).toBeNull();
		expect(readDraft(storage(null))).toBeNull();
		expect(readDraft(storage(''))).toBeNull();
		expect(readDraft(storage('{nope'))).toBeNull();
		expect(readDraft(storage('null'))).toBeNull();
		expect(readDraft(storage('"text"'))).toBeNull();
		expect(readDraft(storage('7'))).toBeNull();
		expect(draftFrom({ title: 'Tea' })).toBeNull();
	});
});

describe('front matter title', () => {
	it('reads the title, unquoting YAML strings', () => {
		expect(frontMatterTitle('---\ntitle: Pancakes\nservings: 2\n---\nMix.')).toBe('Pancakes');
		expect(frontMatterTitle('---\nservings: 2\ntitle:   "Pasta: quick"  \n---\n')).toBe('Pasta: quick');
		expect(frontMatterTitle('---\ntitle: "bad \\q"\n---\n')).toBe('bad \\q');
		expect(frontMatterTitle("---\ntitle: 'Mum''s pie'\n---\n")).toBe("Mum's pie");
		expect(frontMatterTitle('---\ntitle: "\n---\n')).toBe('"');
		expect(frontMatterTitle("---\ntitle: '\n---\n")).toBe("'");
		expect(frontMatterTitle('---\ntitle: "Soup\n---\n')).toBe('"Soup');
		expect(frontMatterTitle('---\ntitle: Soup"\n---\n')).toBe('Soup"');
		expect(frontMatterTitle("---\ntitle: 'Soup\n---\n")).toBe("'Soup");
		expect(frontMatterTitle("---\ntitle: Soup'\n---\n")).toBe("Soup'");
		expect(frontMatterTitle('---\ntitle: " Soup "\n---\n')).toBe('Soup');
	});

	it('finds no title when it is empty, outside the front matter or missing', () => {
		expect(frontMatterTitle('---\ntitle: \nservings: 2\n---\n')).toBeNull();
		expect(frontMatterTitle('---\ntitle: ""\n---\n')).toBeNull();
		expect(frontMatterTitle('Mix.\n---\ntitle: Late\n---\n')).toBeNull();
		expect(frontMatterTitle('---\nservings: 2\n---\ntitle: Body')).toBeNull();
		expect(frontMatterTitle('Just steps.')).toBeNull();
		expect(frontMatterTitle('---\ntitle: Open')).toBeNull();
	});

	it('replaces the title line and keeps the rest', () => {
		const text = '---\ntitle: \nservings: 2\n---\n\nMix.\n';
		expect(setFrontMatterTitle(text, ' Pancakes ')).toBe('---\ntitle: Pancakes\nservings: 2\n---\n\nMix.\n');
		expect(setFrontMatterTitle(text, '')).toBe('---\ntitle:\nservings: 2\n---\n\nMix.\n');
	});

	it('keeps replacement patterns in a title as plain text', () => {
		const text = '---\ntitle: Old\n---\nMix.';
		for (const title of ['Costs $& now', 'Pay $1 or $$2', "Tea $` and $'"])
			expect(setFrontMatterTitle(text, title)).toBe(`---\ntitle: ${title}\n---\nMix.`);
	});

	it('adds a title line to front matter without one, and front matter to text without it', () => {
		expect(setFrontMatterTitle('---\nservings: 2\n---\nMix.', 'Tea')).toBe('---\ntitle: Tea\nservings: 2\n---\nMix.');
		expect(setFrontMatterTitle('---\n---\nMix.', 'Tea')).toBe('---\ntitle: Tea\n---\nMix.');
		expect(setFrontMatterTitle('Mix.', 'Tea')).toBe('---\ntitle: Tea\n---\n\nMix.');
	});

	it('quotes titles YAML would misread', () => {
		for (const title of [
			'Pasta: quick',
			'#1 soup',
			'Soup #1',
			'- dash',
			'"quoted"',
			"'single'",
			'[list]',
			'{map}',
			'*star',
			'&anchor',
			'!tag',
			'|pipe',
			'>fold',
			'%pct',
			'@at',
			'`tick`',
			',comma',
			'?what',
			'ends:'
		])
			expect(frontMatterTitle(setFrontMatterTitle('Mix.', title)), title).toBe(title);
		expect(setFrontMatterTitle('Mix.', 'Pasta: quick')).toContain('title: "Pasta: quick"');
		expect(setFrontMatterTitle('Mix.', '&anchor')).toContain('title: "&anchor"');
		expect(setFrontMatterTitle('Mix.', 'Salt & pepper &')).toContain('title: Salt & pepper &\n');
		expect(setFrontMatterTitle('Mix.', 'Mac & cheese, 3:1')).toContain('title: Mac & cheese, 3:1\n');
		expect(setFrontMatterTitle('Mix.', 'Rice-pudding?')).toContain('title: Rice-pudding?\n');
	});

	it('adds the draft title only when the text has none', () => {
		const draft = { text: 'Mix.', title: 'Tea', imageUrl: null, warnings: [] };
		expect(draftText(draft)).toBe('---\ntitle: Tea\n---\n\nMix.');
		expect(draftText({ ...draft, text: '---\ntitle: Chai\n---\nMix.' })).toBe('---\ntitle: Chai\n---\nMix.');
		expect(draftText({ ...draft, title: null })).toBe('Mix.');
	});
});

describe('paths', () => {
	it('splits a path into folder and name', () => {
		expect(splitPath('Mains/Pasta/Carbonara')).toEqual({ folder: 'Mains/Pasta', name: 'Carbonara' });
		expect(splitPath('Soup')).toEqual({ folder: '', name: 'Soup' });
	});

	it('joins a folder and a name, trimming spaces and slashes', () => {
		expect(joinPath(' /Mains/ ', ' Soup ')).toBe('Mains/Soup');
		expect(joinPath('//', 'Soup')).toBe('Soup');
		expect(joinPath('', 'Soup')).toBe('Soup');
		expect(joinPath('', ' Soup ')).toBe('Soup');
		expect(cleanFolder('//Mains//')).toBe('Mains');
		expect(joinPath('Mains', '')).toBe('Mains/');
		expect(cleanFolder(' / Mains / Soups / ')).toBe('Mains / Soups');
	});

	it('builds the photo URL', () => {
		expect(photoUrl('Mains/Mac & cheese')).toBe('/api/photos/Mains/Mac%20%26%20cheese');
	});
});

function front(size: number) {
	const blanks = ' \t'.repeat(size / 2);
	return { blanks, text: `---\ntitle:${blanks}x${blanks}!\n---\n` };
}

describe('long lines', () => {
	it('reads and sets a title on a 50,000 character line in linear time', () => {
		expectLinear((size) => frontMatterTitle(front(size).text));
		expectLinear((size) => setFrontMatterTitle(front(size).text, 'Tea'));
		const { blanks, text } = front(LONG);
		expect(frontMatterTitle(text)).toBe(`x${blanks}!`);
	});

	it('cleans a folder of 50,000 slashes in linear time', () => {
		expectLinear((size) => cleanFolder(`${'/'.repeat(size)}a${'/'.repeat(size)}b`));
		const slashes = '/'.repeat(LONG);
		expect(cleanFolder(`${slashes}a${slashes}b${slashes}`)).toBe(`a${slashes}b`);
	});
});

describe('saveRequest', () => {
	const base = { text: 'Mix.', title: '', folder: '', name: '', message: '' };

	it('creates a recipe with only the fields that are filled in', () => {
		expect(saveRequest({ ...base, path: null })).toEqual({ url: '/api/recipes', method: 'POST', json: { text: 'Mix.' } });
		expect(saveRequest({ ...base, path: null, title: ' Tea ', folder: ' Drinks/ ', message: ' First go ', name: 'ignored' })).toEqual({
			url: '/api/recipes',
			method: 'POST',
			json: { text: 'Mix.', title: 'Tea', folder: 'Drinks', message: 'First go' }
		});
	});

	it('updates a recipe in place, and sends a path only to rename or move it', () => {
		expect(saveRequest({ ...base, path: 'Drinks/Tea', folder: 'Drinks', name: 'Tea' })).toEqual({
			url: '/api/recipes/Drinks/Tea',
			method: 'PUT',
			json: { text: 'Mix.' }
		});
		expect(saveRequest({ ...base, path: 'Drinks/Tea', folder: '', name: 'Chai', message: ' Renamed ', title: 'x' })).toEqual({
			url: '/api/recipes/Drinks/Tea',
			method: 'PUT',
			json: { text: 'Mix.', path: 'Chai', message: 'Renamed' }
		});
	});
});

describe('renamedNotice', () => {
	it('explains a numbered name given because the title was taken', () => {
		expect(renamedNotice('Soup 2', 'Soup')).toBe('A recipe called “Soup” already exists, so this one is saved as “Soup 2”.');
		expect(renamedNotice('Mains/Pie apple 12', ' Pie: apple ')).toBe(
			'A recipe called “Pie apple” already exists, so this one is saved as “Pie apple 12”.'
		);
		expect(renamedNotice('Untitled recipe 3', '')).toBe(
			'A recipe called “Untitled recipe” already exists, so this one is saved as “Untitled recipe 3”.'
		);
		expect(renamedNotice('Soup 2 2', 'Soup 2')).toBe('A recipe called “Soup 2” already exists, so this one is saved as “Soup 2 2”.');
	});

	it('says nothing when the recipe got the name its title asked for', () => {
		expect(renamedNotice('Soup', 'Soup')).toBeNull();
		expect(renamedNotice('Mains/Soup 2', 'Soup 2')).toBeNull();
		expect(renamedNotice('Soupy 2', 'Soup')).toBeNull();
		expect(renamedNotice('Soup 2x', 'Soup')).toBeNull();
		expect(renamedNotice('Soup  2', 'Soup')).toBeNull();
		expect(renamedNotice('Soup', 'Stew')).toBeNull();
		expect(renamedNotice('Old/Soup 2/Soup', 'Soup')).toBeNull();
		expect(renamedNotice('Old Soup 2', 'Soup')).toBeNull();
	});
});

function at(status: number, isNew: boolean, isRenaming = false, hasFolder = false) {
	return errorField(status, { isNew, renaming: isRenaming, hasFolder });
}

describe('errorField', () => {
	it('puts a taken name next to the title or the name', () => {
		expect(at(409, true)).toBe('title');
		expect(at(409, false, true)).toBe('name');
	});

	it('puts a bad request next to what most likely caused it', () => {
		expect(at(400, false, true)).toBe('name');
		expect(at(400, false, false, true)).toBe('text');
		expect(at(400, true, false, true)).toBe('folder');
		expect(at(400, true)).toBe('text');
	});

	it('shows other failures for the whole form', () => {
		expect(at(500, true, true, true)).toBe('form');
		expect(at(404, false)).toBe('form');
	});
});

function key(init: Partial<KeyboardEvent>) {
	return { key: 's', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...init };
}

describe('isSaveShortcut', () => {
	it('matches Ctrl+S and Cmd+S only', () => {
		expect(isSaveShortcut(key({ ctrlKey: true }))).toBe(true);
		expect(isSaveShortcut(key({ metaKey: true, key: 'S' }))).toBe(true);
		expect(isSaveShortcut(key({}))).toBe(false);
		expect(isSaveShortcut(key({ ctrlKey: true, altKey: true }))).toBe(false);
		expect(isSaveShortcut(key({ metaKey: true, shiftKey: true }))).toBe(false);
		expect(isSaveShortcut(key({ ctrlKey: true, key: 'a' }))).toBe(false);
	});
});

describe('photo messages', () => {
	it('formats sizes in megabytes', () => {
		expect(megabytes(15 * 1024 * 1024)).toBe('15 MB');
		expect(megabytes(1.25 * 1024 * 1024)).toBe('1.3 MB');
	});

	it('says why a photo was refused', () => {
		expect(rejectionMessage(['file-type', 'file-too-large'], 2 * 1024 * 1024)).toBe('That photo is larger than 2 MB. Pick a smaller one.');
		expect(rejectionMessage(['file-type'], 1)).toBe('Pick a JPEG, PNG, WebP or HEIC photo.');
		expect(rejectionMessage(['too-many-files'], 1)).toBe('That file can’t be used as a photo.');
	});
});

function server(response: () => Response = () => Response.json({})) {
	const fetch = vi.fn(async (_url: string, _init: RequestInit) => response());
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

function firstCall(fetch: ReturnType<typeof server>): [string, RequestInit] {
	const call = fetch.mock.calls.at(0);
	if (!call) throw new Error('fetch was not called.');
	return call;
}

describe('savePhoto', () => {
	it('uploads a chosen file, resized, with its type', async () => {
		const fetch = server();
		const file = new File(['pixels'], 'pie.png', { type: 'image/png' });
		expect(await savePhoto('Desserts/Apple pie', file, 'https://example.com/pie.jpg')).toBeNull();
		expect(resize.resizeImage).toHaveBeenCalledWith(file);
		const [url, init] = firstCall(fetch);
		expect(url).toBe('/api/photos/Desserts/Apple%20pie');
		expect(init.method).toBe('PUT');
		expect(init.body).toBeInstanceOf(Blob);
		expect((init.headers as Record<string, string>)['content-type']).toBe('image/jpeg');
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('sends a file without a type as raw bytes', async () => {
		const fetch = server();
		await savePhoto('Pie', new File(['x'], 'pie.heic', { type: 'image/heic' }), null);
		expect((firstCall(fetch)[1].headers as Record<string, string>)['content-type']).toBe('application/octet-stream');
	});

	it('asks the server to download an imported photo', async () => {
		const fetch = server();
		expect(await savePhoto('Tea', undefined, 'https://example.com/tea.jpg')).toBeNull();
		const [url, init] = firstCall(fetch);
		expect(url).toBe('/api/photos/Tea');
		expect(init.method).toBe('POST');
		expect(JSON.parse(init.body as string)).toEqual({ url: 'https://example.com/tea.jpg' });
	});

	it('does nothing without a photo', async () => {
		const fetch = server();
		expect(await savePhoto('Tea', undefined, null)).toBeNull();
		expect(fetch).not.toHaveBeenCalled();
	});

	it('returns the problem when the upload fails', async () => {
		server(() => Response.json({ message: 'The page refused the download' }, { status: 502 }));
		expect(await savePhoto('Tea', undefined, 'https://example.com/tea.jpg')).toBe('The page refused the download');
	});
});
