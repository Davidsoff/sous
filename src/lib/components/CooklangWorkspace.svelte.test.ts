import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ParsedRecipe } from '../cooklang/types';
import CooklangWorkspace from './CooklangWorkspace.svelte';

afterEach(() => vi.unstubAllGlobals());

const meta = {
	title: null,
	description: null,
	tags: [],
	servings: null,
	servingsLabel: null,
	author: null,
	sourceName: null,
	sourceUrl: null,
	course: null,
	cuisine: null,
	difficulty: null,
	diet: [],
	time: { total: null, prep: null, cook: null },
	image: null,
	locale: null,
	custom: {}
};

function parsed(title: string | null, step = 'Mix the '): ParsedRecipe {
	return {
		meta: { ...meta, title },
		ingredients: [{ name: 'flour', quantity: null, note: null, optional: false, hidden: false, reference: null, isReference: false }],
		cookware: [],
		timers: [],
		sections: [
			{
				name: null,
				content: [
					{
						type: 'step',
						step: {
							number: 1,
							items: [
								{ type: 'text', value: step },
								{ type: 'ingredient', index: 0 }
							]
						}
					}
				]
			}
		],
		warnings: []
	};
}

type Preview = (text: string) => Response | Promise<Response>;

function sentText(init: RequestInit): string {
	return (JSON.parse(init.body as string) as { text: string }).text;
}

function server(preview: Preview = () => Response.json(parsed('Preview'))) {
	const fetch = vi.fn(async (_url: string, init: RequestInit) => preview(sentText(init)));
	vi.stubGlobal('fetch', fetch);
	return { fetch, texts: () => fetch.mock.calls.map(([, init]) => sentText(init)) };
}

function setup(options: { text?: string; title?: string; parsed?: ParsedRecipe | null; error?: string } = {}) {
	const props = $state({
		text: options.text ?? 'Mix @flour{}.',
		title: options.title ?? '',
		parsed: options.parsed ?? null,
		error: options.error,
		onTextChange: vi.fn((value: string) => {
			props.text = value;
		})
	});
	render(CooklangWorkspace, props);
	return props;
}

const source = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Cooklang' });
const preview = () => screen.getByRole('region', { name: 'Preview', hidden: true });

describe('CooklangWorkspace', () => {
	it('previews the text at once when it has no parsed recipe', async () => {
		const { texts } = server();
		setup();
		expect(preview().textContent).toContain('Loading the preview…');
		await waitFor(() => {
			expect(preview().textContent).toContain('Mix the flour');
		});
		expect(texts()).toEqual(['Mix @flour{}.']);
		expect(preview().textContent).toContain('Preview');
		expect(screen.getByRole('tablist', { name: 'Editor view' })).toBeTruthy();
		expect(screen.getByRole('tab', { name: 'Edit' })).toBeTruthy();
		expect(screen.getByRole('tab', { name: 'Preview' })).toBeTruthy();
	});

	it('shows a parsed recipe without asking for a preview', async () => {
		const { fetch } = server();
		setup({ parsed: parsed('Pasta') });
		expect(preview().textContent).toContain('Pasta');
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(fetch).not.toHaveBeenCalled();
	});

	it('names the preview after the title, or calls it untitled', async () => {
		server(() => Response.json(parsed(null)));
		const props = setup({ title: 'Tea', parsed: parsed(null) });
		expect(preview().textContent).toContain('Tea');
		props.title = '';
		await waitFor(() => {
			expect(preview().textContent).toContain('Untitled recipe');
		});
	});

	it('updates the preview once, a moment after the text stops changing', async () => {
		const { texts } = server((text) => Response.json(parsed('Soup', `${text} `)));
		const user = userEvent.setup();
		const props = setup({ text: 'a', parsed: parsed('Soup') });
		await user.type(source(), 'bc');
		expect(props.onTextChange).toHaveBeenLastCalledWith('abc', expect.anything());
		expect(texts()).toEqual([]);
		await waitFor(() => {
			expect(texts()).toEqual(['abc']);
		});
		await waitFor(() => {
			expect(preview().textContent).toContain('abc flour');
		});
		props.text = 'from the title';
		await waitFor(() => {
			expect(texts()).toEqual(['abc', 'from the title']);
		});
	});

	it('keeps only the newest preview when answers come back out of order', async () => {
		const answers: ((response: Response) => void)[] = [];
		server(() => {
			return new Promise<Response>((resolve) => {
				answers.push(resolve);
			});
		});
		const props = setup({ text: 'old' });
		await waitFor(() => {
			expect(answers).toHaveLength(1);
		});
		props.text = 'new';
		await waitFor(() => {
			expect(answers).toHaveLength(2);
		});
		answers.at(1)?.(Response.json(parsed('New')));
		await waitFor(() => {
			expect(preview().textContent).toContain('New');
		});
		answers.at(0)?.(Response.json(parsed('Old')));
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(preview().textContent).not.toContain('Old');
	});

	it('ignores a failure of an older preview', async () => {
		const answers: ((response: Response) => void)[] = [];
		server(() => {
			return new Promise<Response>((resolve) => {
				answers.push(resolve);
			});
		});
		const props = setup({ text: 'old' });
		await waitFor(() => {
			expect(answers).toHaveLength(1);
		});
		props.text = 'new';
		await waitFor(() => {
			expect(answers).toHaveLength(2);
		});
		answers.at(0)?.(Response.json({ message: 'Parser crashed' }, { status: 500 }));
		answers.at(1)?.(Response.json(parsed('New')));
		await waitFor(() => {
			expect(preview().textContent).toContain('New');
		});
		expect(screen.queryByRole('status', { hidden: true })).toBeNull();
	});

	it('says when the preview fails, keeps the last good one and clears the problem later', async () => {
		let isFail = true;
		server(() => (isFail ? Response.json({ message: 'Parser crashed' }, { status: 500 }) : Response.json(parsed('Soup 2'))));
		const props = setup({ parsed: parsed('Soup') });
		props.text = 'x';
		const status = await screen.findByRole('status', { hidden: true });
		expect(status.textContent).toBe('The preview couldn’t be updated: Parser crashed');
		expect(preview().textContent).toContain('Soup');
		isFail = false;
		props.text = 'y';
		await waitFor(() => {
			expect(preview().textContent).toContain('Soup 2');
		});
		expect(screen.queryByRole('status', { hidden: true })).toBeNull();
	});

	it('shows only the problem when the first preview fails', async () => {
		server(() => Response.json({ message: 'Parser crashed' }, { status: 500 }));
		setup();
		expect(await screen.findByRole('status', { hidden: true })).toBeTruthy();
		expect(preview().textContent).not.toContain('Loading the preview…');
	});

	it('inserts Cooklang from the toolbar around the selection', async () => {
		server();
		const user = userEvent.setup();
		const props = setup({ text: 'Add salt.', parsed: parsed(null) });
		expect(screen.getByRole('toolbar', { name: 'Insert Cooklang' })).toBeTruthy();
		for (const name of ['Ingredient', 'Cookware', 'Timer', 'Section', 'Note']) expect(screen.getByRole('button', { name })).toBeTruthy();
		source().setSelectionRange(4, 8);
		await user.click(screen.getByRole('button', { name: 'Ingredient' }));
		expect(props.onTextChange).toHaveBeenCalledWith('Add @salt{}.');
		expect(source().value).toBe('Add @salt{}.');
		expect(document.activeElement).toBe(source());
		expect([source().selectionStart, source().selectionEnd]).toEqual([10, 10]);
		source().setSelectionRange(12, 12);
		await user.click(screen.getByRole('button', { name: 'Cookware' }));
		expect(source().value).toMatch(/^Add @salt\{\}\.#/v);
		await user.click(screen.getByRole('button', { name: 'Section' }));
		expect(source().value).toContain('\n\n== ');
	});

	it('marks the text invalid with the error it is given', () => {
		server();
		setup({ parsed: parsed(null), error: 'Write the recipe before saving it.' });
		expect(screen.getByText('Write the recipe before saving it.')).toBeTruthy();
		expect(source().getAttribute('aria-invalid')).toBe('true');
	});

	it('leaves the text valid without an error', () => {
		server();
		setup({ parsed: parsed(null) });
		expect(source().hasAttribute('aria-invalid')).toBe(false);
	});
});
