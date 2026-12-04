import { json } from '@sveltejs/kit';
import { createRecipe } from '#lib/server/api/actions.ts';
import { authorOf } from '#lib/server/auth.ts';
import { readJson } from '#lib/server/input.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	const { store } = locals.app;
	return json({ recipes: store.list(), folders: store.folders() });
};

export const POST: RequestHandler = async ({ locals, request }) => {
	const summary = await createRecipe(locals.app.store, authorOf(locals.user), await readJson(request));
	return json(summary, { status: 201 });
};
