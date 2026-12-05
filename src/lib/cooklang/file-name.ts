export function fileNameFor(title: string): string {
	const name = title
		.normalize('NFC')
		.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, ' ')
		.replace(/^\.+/, '')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 120)
		.trim();
	return name || 'Untitled recipe';
}
