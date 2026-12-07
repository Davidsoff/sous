export class ImportError extends Error {
	constructor(
		message: string,
		readonly status = 422,
		options?: ErrorOptions
	) {
		super(message, options);
		this.name = 'ImportError';
	}
}
