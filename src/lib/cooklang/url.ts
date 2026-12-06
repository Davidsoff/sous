export function isWebUrl(value: string | null): value is string {
	try {
		// new URL() throws for null and for the empty string.
		const url = new URL(value as string);
		return url.protocol === 'http:' || url.protocol === 'https:';
	} catch {
		return false;
	}
}
