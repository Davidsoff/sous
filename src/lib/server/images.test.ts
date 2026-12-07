import { describe, expect, it } from 'vitest';
import { checkImage, checkImageSize, sniffImage } from './images';

const bytes = (...parts: (string | number[])[]) =>
	new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? Array.from(p, (c) => c.codePointAt(0) ?? 0) : p)));

describe('sniffImage', () => {
	it('recognises photos', () => {
		expect(sniffImage(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
		expect(sniffImage(bytes([0x89], 'PNG\r\n\u{1A}\n'))).toBe('png');
		expect(sniffImage(bytes('RIFF', [1, 2, 3, 4], 'WEBPVP8 '))).toBe('webp');
		for (const brand of ['heic', 'heix', 'hevc', 'mif1', 'msf1']) {
			expect(sniffImage(bytes([0, 0, 0, 24], 'ftyp', brand))).toBe('heic');
		}
	});
	it('rejects everything else', () => {
		expect(sniffImage(bytes([0xff, 0xd8, 0x00]))).toBeNull();
		expect(sniffImage(bytes([0xff, 0x00, 0xff]))).toBeNull();
		expect(sniffImage(bytes([0x00, 0xd8, 0xff]))).toBeNull();
		expect(sniffImage(bytes([0x89], 'PNG\r\n\u{1A}'))).toBeNull();
		expect(sniffImage(bytes([0x88], 'PNG\r\n\u{1A}\n'))).toBeNull();
		expect(sniffImage(bytes('RIFF', [1, 2, 3, 4], 'WAVE'))).toBeNull();
		expect(sniffImage(bytes([0, 0, 0, 24], 'ftyp', 'mp42'))).toBeNull();
		expect(sniffImage(bytes('GIF89a'))).toBeNull();
		expect(sniffImage(bytes('RIFX', [1, 2, 3, 4], 'WEBPVP8 '))).toBeNull();
		expect(sniffImage(bytes([0, 0, 0, 24], 'ftyx', 'heic'))).toBeNull();
		expect(sniffImage(new Uint8Array())).toBeNull();
	});
});

const jpeg = bytes([0xff, 0xd8, 0xff, 0xe0]);

describe('checkImage', () => {
	it('returns the type of a photo that fits', () => {
		expect(checkImage(jpeg, 4)).toBe('jpg');
		expect(() => {
			checkImageSize(4, 4);
		}).not.toThrow();
	});
	it('refuses photos that are too large with 413', () => {
		expect(() => checkImage(new Uint8Array(1024 * 1024 + 1), 1024 * 1024)).toThrow(
			expect.objectContaining({ status: 413, message: 'The photo is larger than 1 MB' })
		);
		expect(() => {
			checkImageSize(3 * 1024 * 1024, 2 * 1024 * 1024, 'soup.jpg');
		}).toThrow(expect.objectContaining({ status: 413, message: 'soup.jpg is larger than 2 MB' }));
	});
	it('refuses files that are not photos with 415', () => {
		expect(() => checkImage(bytes('GIF89a'), 100)).toThrow(
			expect.objectContaining({ status: 415, message: 'The photo is not a JPEG, PNG, WebP or HEIC image' })
		);
		expect(() => checkImage(bytes('GIF89a'), 100, 'cat.gif')).toThrow(
			expect.objectContaining({ status: 415, message: 'cat.gif is not a JPEG, PNG, WebP or HEIC image' })
		);
	});
});
