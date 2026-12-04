import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => json(locals.app.store.syncStatus());

/** Commits pending edits, pulls and pushes right away. */
export const POST: RequestHandler = async ({ locals }) => json(await locals.app.store.syncNow());
