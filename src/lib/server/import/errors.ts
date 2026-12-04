/** Something about the page, text or photo meant no recipe could be made from it. */
export class ImportError extends Error {
	constructor(
		message: string,
		readonly status = 422
	) {
		super(message);
		this.name = 'ImportError';
	}
}
