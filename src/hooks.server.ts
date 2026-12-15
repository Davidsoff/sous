import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { authenticate } from '#lib/server/auth.ts';
import { appContext, shutdown } from '#lib/server/context.ts';
import { messageFor, statusFor } from '#lib/server/errors.ts';

export const init: ServerInit = async () => {
	await appContext();
	process.on('sveltekit:shutdown', () => {
		void shutdown().catch((error: unknown) => {
			console.error('Sous could not shut down cleanly:', error);
		});
	});
};

export const handle: Handle = async ({ event, resolve }) => {
	if (event.url.pathname === '/healthz') return resolve(event);
	const app = await appContext();
	const result = authenticate(event.request.headers, event.getClientAddress(), app.config.auth, app.proxies);
	if (!result.ok) {
		return event.url.pathname.startsWith('/api/')
			? Response.json({ message: result.message }, { status: result.status })
			: new Response(result.message, { status: result.status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
	}
	event.locals.user = result.user;
	event.locals.app = app;
	return resolve(event);
};

export const handleError: HandleServerError = ({ kind, error }): App.Error | undefined => {
	if (kind !== 'unknown') return undefined;
	const status = statusFor(error);
	if (status !== null) return { status, message: messageFor(error) };
	console.error(error);
	return undefined;
};
