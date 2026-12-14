import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => Response.json(locals.app.store.syncStatus());

export const POST: RequestHandler = async ({ locals }) => Response.json(await locals.app.store.syncNow());
