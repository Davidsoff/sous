import type { ImageExtension } from './paths';

/** Works out an image's type from its first bytes rather than trusting the upload's label. */
export function sniffImage(bytes: Uint8Array): ImageExtension | null {
	const at = (offset: number, text: string) => [...text].every((c, i) => bytes[offset + i] === c.charCodeAt(0));
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
	if (bytes[0] === 0x89 && at(1, 'PNG\r\n\x1a\n')) return 'png';
	if (at(0, 'RIFF') && at(8, 'WEBP')) return 'webp';
	if (at(4, 'ftyp') && ['heic', 'heix', 'hevc', 'mif1', 'msf1'].some((brand) => at(8, brand))) return 'heic';
	return null;
}
