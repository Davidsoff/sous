import { ImportError } from './import/errors';
import type { ImageExtension } from './paths';

function hasTextAt(bytes: Uint8Array, offset: number, text: string): boolean {
	const codes = Array.from(text, (char) => char.codePointAt(0));
	return codes.every((code, index) => bytes[offset + index] === code);
}

// Goes by the first bytes rather than trusting the upload's label.
export function sniffImage(bytes: Uint8Array): ImageExtension | null {
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
	const hasAt = (offset: number, text: string): boolean => hasTextAt(bytes, offset, text);
	if (bytes[0] === 0x89 && hasAt(1, 'PNG\r\n\u{1A}\n')) return 'png';
	if (hasAt(0, 'RIFF') && hasAt(8, 'WEBP')) return 'webp';
	if (hasAt(4, 'ftyp') && ['heic', 'heix', 'hevc', 'mif1', 'msf1'].some((brand) => hasAt(8, brand))) return 'heic';
	return null;
}

export function checkImageSize(size: number, maxBytes: number, name = 'The photo'): void {
	if (size > maxBytes) throw new ImportError(`${name} is larger than ${String(maxBytes / 1024 / 1024)} MB`, 413);
}

export function checkImage(bytes: Uint8Array, maxBytes: number, name = 'The photo'): ImageExtension {
	checkImageSize(bytes.length, maxBytes, name);
	const extension = sniffImage(bytes);
	if (!extension) throw new ImportError(`${name} is not a JPEG, PNG, WebP or HEIC image`, 415);
	return extension;
}
