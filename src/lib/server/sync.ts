import { db } from '$lib/server/db/index.js';
import { matches, settings, teams } from '$lib/server/db/schema.js';
import { getTeams, getGames } from '$lib/server/swiss-volley.js';
import { UPCOMING_LOOKBACK_MS } from '$lib/server/match-service.js';
import { shouldSync } from '$lib/server/sync-throttle.js';
import { getDefaultTemplate, templateToMatchColors } from '$lib/server/design-template.js';
import { eq, and } from 'drizzle-orm';

/** Sync teams from Swiss Volley API into local DB. */
export async function syncTeams(orgId: string): Promise<number> {
	const svTeams = await getTeams(orgId);

	let synced = 0;
	for (const svTeam of svTeams) {
		const svId = String(svTeam.teamId);
		const gender = svTeam.gender.toUpperCase();
		const leagueMatch = svTeam.league.caption.match(/^(\d+)\.\s*Liga\s*(.*)/i);
		const league = leagueMatch ? `${leagueMatch[1]}L` : svTeam.league.caption;
		const qualifier = leagueMatch?.[2]?.trim() || '';
		const letter = svTeam.caption.replace(svTeam.club.clubCaption, '').trim();
		const name = [league, qualifier, letter, gender].filter(Boolean).join(' ');

		const existing = await db.query.teams.findFirst({
			where: and(eq(teams.orgId, orgId), eq(teams.swissVolleyTeamId, svId))
		});

		if (existing) {
			await db.update(teams).set({ name }).where(eq(teams.id, existing.id));
		} else {
			await db.insert(teams).values({ orgId, name, swissVolleyTeamId: svId });
		}
		synced++;
	}

	return synced;
}

/** How far ahead matches are imported. */
export const SYNC_AHEAD_MS = 8 * 7 * 24 * 60 * 60 * 1000;

/**
 * Sync the coming weeks' matches for a team from Swiss Volley API into local DB. Games without a play
 * date or older than UPCOMING_LOOKBACK_MS are skipped so past games are never stored as upcoming.
 */
export async function syncMatches(
	teamId: number,
	svTeamId: string,
	orgId: string,
	now: Date = new Date()
): Promise<number> {
	const cutoff = now.getTime() - UPCOMING_LOOKBACK_MS;
	const games = await getGames(orgId, new Date(cutoff), new Date(now.getTime() + SYNC_AHEAD_MS));
	const numericSvTeamId = parseInt(svTeamId);
	const svGames = games.filter(
		(g) =>
			(g.teams.home.teamId === numericSvTeamId || g.teams.away.teamId === numericSvTeamId) &&
			g.playDateUtc &&
			new Date(g.playDateUtc).getTime() >= cutoff
	);

	const defaultTemplate = await getDefaultTemplate(orgId);
	const templateColors = defaultTemplate ? templateToMatchColors(defaultTemplate) : {};

	let synced = 0;
	for (const game of svGames) {
		const matchId = String(game.gameId);

		const existing = await db.query.matches.findFirst({
			where: and(eq(matches.teamId, teamId), eq(matches.swissVolleyMatchId, matchId))
		});

		const venue = game.hall ? `${game.hall.caption}, ${game.hall.city}` : null;

		if (existing) {
			if (existing.status === 'live' || existing.status === 'finished') continue;

			await db
				.update(matches)
				.set({
					homeTeamName: game.teams.home.caption.trim(),
					guestTeamName: game.teams.away.caption.trim(),
					homeTeamLogo: game.teams.home.logo ?? null,
					guestTeamLogo: game.teams.away.logo ?? null,
					scheduledAt: game.playDateUtc ? new Date(game.playDateUtc) : null,
					venue,
					league: game.league.caption,
					updatedAt: new Date()
				})
				.where(eq(matches.id, existing.id));
		} else {
			await db.insert(matches).values({
				orgId,
				teamId,
				homeTeamName: game.teams.home.caption.trim(),
				guestTeamName: game.teams.away.caption.trim(),
				homeTeamLogo: game.teams.home.logo ?? null,
				guestTeamLogo: game.teams.away.logo ?? null,
				scheduledAt: game.playDateUtc ? new Date(game.playDateUtc) : null,
				venue,
				league: game.league.caption,
				swissVolleyMatchId: matchId,
				status: 'upcoming',
				...templateColors
			});
		}
		synced++;
	}

	return synced;
}

async function getSyncTargets(orgId: string): Promise<(typeof teams.$inferSelect)[]> {
	const [orgTeams, pinnedRow] = await Promise.all([
		db.select().from(teams).where(eq(teams.orgId, orgId)),
		db.query.settings.findFirst({
			where: and(eq(settings.orgId, orgId), eq(settings.key, 'pinnedTeams'))
		})
	]);
	const pinnedIds: number[] = pinnedRow ? JSON.parse(pinnedRow.value) : [];
	const pinnedTeams = orgTeams.filter((t) => pinnedIds.includes(t.id));
	const candidates = pinnedTeams.length > 0 ? pinnedTeams : orgTeams;
	return candidates.filter((t) => t.swissVolleyTeamId);
}

/**
 * Sync matches of the org's pinned teams (all teams when none is pinned), throttled per team like
 * the team page. A failing team is logged and does not stop the others.
 */
export async function syncPinnedTeamMatches(orgId: string): Promise<void> {
	const targets = await getSyncTargets(orgId);
	for (const team of targets) {
		if (!shouldSync(`matches:${orgId}:${team.id}`)) continue;
		try {
			await syncMatches(team.id, team.swissVolleyTeamId!, orgId);
		} catch (e) {
			const message = e instanceof Error ? e.message : String(e);
			console.error(`[sync] match sync failed orgId=${orgId} teamId=${team.id}: ${message}`);
		}
	}
}
