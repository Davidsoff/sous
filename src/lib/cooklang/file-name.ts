export function fileNameFor(title: string): string {
	const name = title
		.normalize('NFC')
		.replaceAll(/[\x00-\x1F"*/:<?\\>|\x7F]/g, ' ')
		.replace(/^\.+/, '')
		.replaceAll(/\s+/g, ' ')
		.trim()
		.slice(0, 120)
		.trim();
	return name || 'Untitled recipe';
}
