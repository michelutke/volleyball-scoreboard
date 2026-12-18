import { error } from '@sveltejs/kit';
import { db } from '$lib/server/db/index.js';
import { matches } from '$lib/server/db/schema.js';
import { loadMatchOverlayData, overlayTokenMatches } from '$lib/server/overlay-data.js';
import { eq } from 'drizzle-orm';
import type { PageServerLoad } from './$types.js';

export const load: PageServerLoad = async ({ params, url }) => {
	const matchId = parseInt(params.matchId);

	const match = await db.query.matches.findFirst({
		where: eq(matches.id, matchId)
	});
	if (!match) error(404, 'Match not found');

	// Match ids are sequential: only the token proves the caller got the URL from the org.
	const hasMatchAccess = overlayTokenMatches(url.searchParams.get('t'), match.overlayToken);
	return loadMatchOverlayData(matchId, hasMatchAccess);
};
