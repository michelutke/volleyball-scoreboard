import type { RequestHandler } from './$types.js';
import { authenticateMobile, mobileJson } from '$lib/server/mobile-api';
import { getClubName, listMobileMatches } from '$lib/server/match-service';
import { syncPinnedTeamMatches } from '$lib/server/sync';

const SYNC_TIMEOUT_MS = 5000;

async function syncWithTimeout(orgId: string): Promise<void> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<void>((resolve) => {
		timer = setTimeout(resolve, SYNC_TIMEOUT_MS);
	});
	const sync = syncPinnedTeamMatches(orgId).catch((e) => {
		const message = e instanceof Error ? e.message : String(e);
		console.error(`[mobile-matches] sync failed orgId=${orgId}: ${message}`);
	});
	await Promise.race([sync, timeout]);
	clearTimeout(timer);
}

export const GET: RequestHandler = async ({ request }) => {
	const identity = await authenticateMobile(request);
	if (identity instanceof Response) return identity;
	await syncWithTimeout(identity.orgId);
	const [orgName, matches] = await Promise.all([
		getClubName(identity.orgId),
		listMobileMatches(identity.orgId)
	]);
	return mobileJson({ orgName, matches });
};
