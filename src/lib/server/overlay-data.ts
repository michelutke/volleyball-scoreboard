import { db } from '$lib/server/db/index.js';
import { designTemplates, matches, scores, settings, timeouts } from '$lib/server/db/schema.js';
import { toMatchState } from '$lib/server/match-state.js';
import { getActiveShowPayload } from '$lib/server/lineup.js';
import type { LineupShowPayload, MatchState } from '$lib/types.js';
import { eq, desc, and } from 'drizzle-orm';
import { timingSafeEqual } from 'node:crypto';

/**
 * Never carries the custom code itself: only /api/overlay-sandbox serves it. Page data of the
 * public overlay pages is readable by anyone who can guess the URL.
 */
export interface MatchOverlayDesign {
	hasCustomCode: boolean;
	templateId: number | null;
	/** Lets the sandbox serve a private template outside a session; null without match access. */
	overlayToken: string | null;
	scoreboardLayout: string | null;
	scoreboardOptions: Record<string, unknown> | null;
}

export interface MatchOverlayData extends MatchOverlayDesign {
	match: MatchState | null;
	timeouts: { home: number; guest: number };
	lineupShow: LineupShowPayload | null;
}

/** Constant-time check of the `?t=` overlay token against the match's token. */
export function overlayTokenMatches(given: string | null, expected: string): boolean {
	if (!given) return false;
	const a = Buffer.from(given);
	const b = Buffer.from(expected);
	return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * `hasMatchAccess`: the caller proved it may see this match's overlay (org session, control
 * token, overlay token or the org's own permalink). Without it a private custom design is hidden
 * and the built-in scoreboard is shown instead.
 */
export async function loadMatchOverlayDesign(
	match: typeof matches.$inferSelect,
	hasMatchAccess: boolean
): Promise<MatchOverlayDesign> {
	const [template, orgSettings] = await Promise.all([
		match.designTemplateId
			? db.query.designTemplates.findFirst({ where: eq(designTemplates.id, match.designTemplateId) })
			: Promise.resolve(null),
		db.query.settings.findMany({ where: eq(settings.orgId, match.orgId) })
	]);

	const templateUsable = !!template && (template.orgId === match.orgId || template.isPublic);
	const orgLayout = orgSettings.find((r) => r.key === 'defaultScoreboardLayout')?.value ?? null;
	const orgOptionsRaw = orgSettings.find((r) => r.key === 'defaultScoreboardOptions')?.value ?? null;
	let orgOptions: Record<string, unknown> | null = null;
	if (orgOptionsRaw) {
		try {
			orgOptions = JSON.parse(orgOptionsRaw);
		} catch {
			orgOptions = null;
		}
	}

	// Custom code only from the match's own org or a public template (never another org's private one)
	const showCustomCode = templateUsable && !!template.customCode && (template.isPublic || hasMatchAccess);

	return {
		hasCustomCode: showCustomCode,
		templateId: templateUsable ? template.id : null,
		overlayToken: hasMatchAccess ? match.overlayToken : null,
		scoreboardLayout: match.scoreboardLayout ?? orgLayout,
		scoreboardOptions: (match.scoreboardOptions as Record<string, unknown> | null) ?? orgOptions
	};
}

export async function loadMatchOverlayData(matchId: number, hasMatchAccess: boolean): Promise<MatchOverlayData> {
	const match = await db.query.matches.findFirst({
		where: eq(matches.id, matchId)
	});
	if (!match) {
		return {
			match: null,
			timeouts: { home: 0, guest: 0 },
			hasCustomCode: false,
			templateId: null,
			overlayToken: null,
			scoreboardLayout: null,
			scoreboardOptions: null,
			lineupShow: null
		};
	}

	const score = await db.query.scores.findFirst({
		where: eq(scores.matchId, matchId),
		orderBy: desc(scores.createdAt)
	});

	if (!score) {
		return {
			match: null,
			timeouts: { home: 0, guest: 0 },
			hasCustomCode: false,
			templateId: null,
			overlayToken: null,
			scoreboardLayout: null,
			scoreboardOptions: null,
			lineupShow: await getActiveShowPayload(match)
		};
	}

	const [homeTimeouts, guestTimeouts, design, lineupShow] = await Promise.all([
		db.query.timeouts.findMany({
			where: and(eq(timeouts.matchId, matchId), eq(timeouts.team, 'home'), eq(timeouts.set, score.currentSet))
		}),
		db.query.timeouts.findMany({
			where: and(eq(timeouts.matchId, matchId), eq(timeouts.team, 'guest'), eq(timeouts.set, score.currentSet))
		}),
		loadMatchOverlayDesign(match, hasMatchAccess),
		getActiveShowPayload(match)
	]);

	return {
		match: toMatchState(match, score),
		timeouts: { home: homeTimeouts.length, guest: guestTimeouts.length },
		lineupShow,
		...design
	};
}
