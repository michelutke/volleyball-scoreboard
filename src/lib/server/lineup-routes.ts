import { json, type RequestEvent, type RequestHandler } from '@sveltejs/kit';
import { getGuestMatch, getOrgMatch, type MatchRow } from '$lib/server/match-service.js';
import {
	carryLineups,
	getActiveShow,
	getCurrentSet,
	getLineups,
	getRosters,
	hideLineup,
	resetLineup,
	saveLineup,
	showLineup,
	type ServiceResult
} from '$lib/server/lineup.js';
import { lineupCarrySchema, lineupInputSchema, lineupParamsSchema, lineupShowSchema } from '$lib/server/validation.js';

export type MatchResolver = (event: RequestEvent) => Promise<MatchRow | Response>;

const NOT_FOUND = { error: 'Match not found' };
const INVALID_INPUT = { error: 'Invalid input' };

/** Signed in scorers: the match must belong to the caller's org. */
export const orgMatchResolver: MatchResolver = async ({ params, locals }) => {
	const matchId = /^\d+$/.test(params.matchId ?? '') ? parseInt(params.matchId!, 10) : null;
	const match = matchId === null ? null : await getOrgMatch(locals.orgId, matchId);
	return match ?? json(NOT_FOUND, { status: 404 });
};

/** Guests: the control token resolves the match; unknown tokens give 404, past the grace period 410. */
export const guestMatchResolver: MatchResolver = async ({ params }) => {
	const match = await getGuestMatch(params.controlToken ?? '');
	if (match === 'expired') return json({ error: 'Link expired' }, { status: 410 });
	return match ?? json(NOT_FOUND, { status: 404 });
};

async function readJson(request: Request): Promise<unknown> {
	try {
		return await request.json();
	} catch (error) {
		if (error instanceof SyntaxError) return undefined;
		throw error;
	}
}

function respond<T>(result: ServiceResult<T>, wrap: (data: T) => unknown = (data) => data): Response {
	if (result.ok) return json(wrap(result.data));
	return json({ error: result.error, issues: result.issues, sides: result.sides }, { status: result.status });
}

function withMatch(resolve: MatchResolver, handler: (match: MatchRow, event: RequestEvent) => Promise<Response>): RequestHandler {
	return async (event) => {
		const match = await resolve(event);
		return match instanceof Response ? match : handler(match, event);
	};
}

/** GET: stored lineups, current set and the active show. */
export function lineupListHandlers(resolve: MatchResolver): { GET: RequestHandler } {
	return {
		GET: withMatch(resolve, async (match) => {
			const [lineups, currentSet] = await Promise.all([getLineups(match.id), getCurrentSet(match.id)]);
			return json({ currentSet, lineups, show: getActiveShow(match) });
		})
	};
}

/** PUT saves, DELETE resets the lineup of one set and team. */
export function lineupItemHandlers(resolve: MatchResolver): { PUT: RequestHandler; DELETE: RequestHandler } {
	return {
		PUT: withMatch(resolve, async (match, { params, request }) => {
			const target = lineupParamsSchema.safeParse(params);
			const input = lineupInputSchema.safeParse(await readJson(request));
			if (!target.success || !input.success) return json(INVALID_INPUT, { status: 400 });
			return respond(await saveLineup(match, target.data.setNumber, target.data.team, input.data));
		}),
		DELETE: withMatch(resolve, async (match, { params }) => {
			const target = lineupParamsSchema.safeParse(params);
			if (!target.success) return json(INVALID_INPUT, { status: 400 });
			return json(await resetLineup(match, target.data.setNumber, target.data.team));
		})
	};
}

/** POST: carries the lineup of an earlier set into another set. */
export function lineupCarryHandlers(resolve: MatchResolver): { POST: RequestHandler } {
	return {
		POST: withMatch(resolve, async (match, { request }) => {
			const body = lineupCarrySchema.safeParse(await readJson(request));
			if (!body.success) return json(INVALID_INPUT, { status: 400 });
			return respond(await carryLineups(match, body.data));
		})
	};
}

/** POST shows the lineup in the stream, DELETE hides it. */
export function lineupShowHandlers(resolve: MatchResolver): { POST: RequestHandler; DELETE: RequestHandler } {
	return {
		POST: withMatch(resolve, async (match, { request }) => {
			const body = lineupShowSchema.safeParse(await readJson(request));
			if (!body.success) return json(INVALID_INPUT, { status: 400 });
			return respond(await showLineup(match, body.data), (show) => ({ show }));
		}),
		DELETE: withMatch(resolve, async (match) => {
			await hideLineup(match);
			return json({ show: null });
		})
	};
}

/** GET: rosters of both teams. */
export function lineupRosterHandlers(resolve: MatchResolver): { GET: RequestHandler } {
	return {
		GET: withMatch(resolve, async (match) => json(await getRosters(match)))
	};
}
