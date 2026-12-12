export function isWebUrl(value: string | null): value is string {
	// String(null) is "null", which is not a URL.
	const text = String(value);
	if (!URL.canParse(text)) return false;
	const { protocol } = new URL(text);
	return protocol === 'http:' || protocol === 'https:';
}
