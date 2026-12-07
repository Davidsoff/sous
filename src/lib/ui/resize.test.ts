import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitWithin, MAX_PHOTO_SIDE, PHOTO_QUALITY, resizeImage } from './resize';

interface Stubs {
	width?: number;
	height?: number;
	decode?: 'fail';
	context?: 'none';
	output?: Blob | null;
}

function stub(options: Stubs = {}) {
	const bitmap = { width: options.width ?? 4000, height: options.height ?? 3000, close: vi.fn() };
	const createImageBitmap = vi.fn(async () => {
		if (options.decode === 'fail') throw new Error('unsupported');
		return bitmap;
	});
	const context = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
	const output = options.output === undefined ? new Blob(['jpeg'], { type: 'image/jpeg' }) : options.output;
	const canvas = {
		width: 0,
		height: 0,
		getContext: vi.fn(() => (options.context === 'none' ? null : context)),
		toBlob: vi.fn((done: (blob: Blob | null) => void) => {
			done(output);
		})
	};
	const document = { createElement: vi.fn(() => canvas) };
	vi.stubGlobal('createImageBitmap', createImageBitmap);
	vi.stubGlobal('document', document);
	return { bitmap, createImageBitmap, context, canvas, document, output };
}

const png = new Blob(['png'], { type: 'image/png' });
const jpeg = new Blob(['jpeg'], { type: 'image/jpeg' });

afterEach(() => vi.unstubAllGlobals());

describe('fitWithin', () => {
	it('scales the longer side down to the limit and keeps the ratio', () => {
		expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
		expect(fitWithin(3000, 4000, 2000)).toEqual({ width: 1500, height: 2000 });
		expect(fitWithin(3001, 1000, 2000)).toEqual({ width: 2000, height: 666 });
	});

	it('never scales up and never drops below one pixel', () => {
		expect(fitWithin(800, 600, 2000)).toEqual({ width: 800, height: 600 });
		expect(fitWithin(2000, 2000, 2000)).toEqual({ width: 2000, height: 2000 });
		expect(fitWithin(10_000, 1, 2000)).toEqual({ width: 2000, height: 1 });
	});
});

describe('resizeImage', () => {
	it('draws a large photo onto a 2000 px canvas over white and encodes a JPEG', async () => {
		const { bitmap, createImageBitmap, context, canvas, document, output } = stub();
		expect(MAX_PHOTO_SIDE).toBe(2000);
		expect(await resizeImage(png)).toBe(output);
		expect(createImageBitmap).toHaveBeenCalledWith(png, { imageOrientation: 'from-image' });
		expect(document.createElement).toHaveBeenCalledWith('canvas');
		expect(canvas.width).toBe(2000);
		expect(canvas.height).toBe(1500);
		expect(canvas.getContext).toHaveBeenCalledWith('2d');
		expect(context.fillStyle).toBe('#fff');
		expect(context.fillRect).toHaveBeenCalledWith(0, 0, 2000, 1500);
		expect(context.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 2000, 1500);
		expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', PHOTO_QUALITY);
		expect(PHOTO_QUALITY).toBeCloseTo(0.85);
		expect(bitmap.close).toHaveBeenCalledOnce();
	});

	it('takes another size and quality', async () => {
		const { canvas } = stub({ width: 1000, height: 500 });
		await resizeImage(png, { maxSide: 500, quality: 0.5 });
		expect([canvas.width, canvas.height]).toEqual([500, 250]);
		expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.5);
	});

	it('keeps a JPEG that is already small enough', async () => {
		const { bitmap, document } = stub({ width: 1200, height: 900 });
		expect(await resizeImage(jpeg)).toBe(jpeg);
		expect(document.createElement).not.toHaveBeenCalled();
		expect(bitmap.close).toHaveBeenCalledOnce();
	});

	it('re-encodes a small photo that isn’t a JPEG, and a large JPEG', async () => {
		const small = stub({ width: 1200, height: 900 });
		expect(await resizeImage(png)).toBe(small.output);
		expect([small.canvas.width, small.canvas.height]).toEqual([1200, 900]);
		const tall = stub({ width: 1200, height: 2400 });
		expect(await resizeImage(jpeg)).toBe(tall.output);
		expect([tall.canvas.width, tall.canvas.height]).toEqual([1000, 2000]);
		const wide = stub({ width: 2400, height: 1200 });
		expect(await resizeImage(jpeg)).toBe(wide.output);
	});

	it('re-encodes a JPEG strip when only one side shrinks', async () => {
		const strip = stub({ width: 5000, height: 1 });
		expect(await resizeImage(jpeg)).toBe(strip.output);
		expect([strip.canvas.width, strip.canvas.height]).toEqual([2000, 1]);
		const pole = stub({ width: 1, height: 5000 });
		expect(await resizeImage(jpeg)).toBe(pole.output);
		expect([pole.canvas.width, pole.canvas.height]).toEqual([1, 2000]);
	});

	it('returns a photo the browser can’t decode unchanged', async () => {
		const { document } = stub({ decode: 'fail' });
		const heic = new Blob(['heic'], { type: 'image/heic' });
		expect(await resizeImage(heic)).toBe(heic);
		expect(document.createElement).not.toHaveBeenCalled();
	});

	it('fails when there is no canvas context or no JPEG, and still frees the bitmap', async () => {
		const none = stub({ context: 'none' });
		await expect(resizeImage(png)).rejects.toThrow('This browser can’t resize photos');
		expect(none.bitmap.close).toHaveBeenCalledOnce();
		const empty = stub({ output: null });
		await expect(resizeImage(png)).rejects.toThrow('Couldn’t turn the photo into a JPEG');
		expect(empty.bitmap.close).toHaveBeenCalledOnce();
	});
});
