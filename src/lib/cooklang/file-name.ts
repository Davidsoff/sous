export function fileNameFor(title: string): string {
	const name = title
		.normalize('NFC')
		.replaceAll(/["*\/:<>?\\\|[\p{Cc}&&\p{ASCII}]]/gv, ' ')
		.replace(/^\.+/v, '')
		.replaceAll(/\s+/gv, ' ')
		.trim()
		.slice(0, 120)
		.trim();
	return name || 'Untitled recipe';
}
