export const MAX_PHOTO_SIDE = 2000;
export const PHOTO_QUALITY = 0.85;

export interface ResizeOptions {
	maxSide?: number;
	quality?: number;
}

export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
	const scale = Math.min(1, maxSide / Math.max(width, height));
	return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
	return new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(blob) => {
				if (blob) resolve(blob);
				else reject(new Error('Couldn’t turn the photo into a JPEG'));
			},
			'image/jpeg',
			quality
		);
	});
}

async function redraw(file: Blob, bitmap: ImageBitmap, options: ResizeOptions): Promise<Blob> {
	const size = fitWithin(bitmap.width, bitmap.height, options.maxSide ?? MAX_PHOTO_SIDE);
	if (file.type === 'image/jpeg' && size.width === bitmap.width && size.height === bitmap.height) return file;
	const canvas = document.createElement('canvas');
	canvas.width = size.width;
	canvas.height = size.height;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('This browser can’t resize photos');
	context.fillStyle = '#fff';
	context.fillRect(0, 0, size.width, size.height);
	context.drawImage(bitmap, 0, 0, size.width, size.height);
	return toJpeg(canvas, options.quality ?? PHOTO_QUALITY);
}

export async function resizeImage(file: Blob, options: ResizeOptions = {}): Promise<Blob> {
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
	} catch {
		// Most browsers can't decode HEIC; the server accepts it as it is.
		return file;
	}
	try {
		return await redraw(file, bitmap, options);
	} finally {
		bitmap.close();
	}
}
