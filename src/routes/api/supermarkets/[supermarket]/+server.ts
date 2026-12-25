import { basketReview } from '#lib/server/supermarket/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params }) => Response.json(await basketReview(locals.app.store, params.supermarket));
