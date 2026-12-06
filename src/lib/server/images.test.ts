import { describe, expect, it } from 'vitest';
import { sniffImage } from './images';

const bytes = (...parts: Array<string | number[]>) =>
	new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));

describe('sniffImage', () => {
	it('recognises photos', () => {
		expect(sniffImage(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
		expect(sniffImage(bytes([0x89], 'PNG\r\n\x1a\n'))).toBe('png');
		expect(sniffImage(bytes('RIFF', [1, 2, 3, 4], 'WEBPVP8 '))).toBe('webp');
		for (const brand of ['heic', 'heix', 'hevc', 'mif1', 'msf1']) {
			expect(sniffImage(bytes([0, 0, 0, 24], 'ftyp', brand))).toBe('heic');
		}
	});
	it('rejects everything else', () => {
		expect(sniffImage(bytes([0xff, 0xd8, 0x00]))).toBeNull();
		expect(sniffImage(bytes([0xff, 0x00, 0xff]))).toBeNull();
		expect(sniffImage(bytes([0x00, 0xd8, 0xff]))).toBeNull();
		expect(sniffImage(bytes([0x89], 'PNG\r\n\x1a'))).toBeNull();
		expect(sniffImage(bytes([0x88], 'PNG\r\n\x1a\n'))).toBeNull();
		expect(sniffImage(bytes('RIFF', [1, 2, 3, 4], 'WAVE'))).toBeNull();
		expect(sniffImage(bytes([0, 0, 0, 24], 'ftyp', 'mp42'))).toBeNull();
		expect(sniffImage(bytes('GIF89a'))).toBeNull();
		expect(sniffImage(bytes('RIFX', [1, 2, 3, 4], 'WEBPVP8 '))).toBeNull();
		expect(sniffImage(bytes([0, 0, 0, 24], 'ftyx', 'heic'))).toBeNull();
		expect(sniffImage(new Uint8Array())).toBeNull();
	});
});
