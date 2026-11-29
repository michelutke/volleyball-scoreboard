import type { ApiResult, LineupApi } from '$lib/lineup-client.js';
import type { Lineup, LineupStatus, Team } from '$lib/types.js';
import { lineupFor, lineupVersion } from '$lib/lineup.js';

export type SideChoice = Team | 'both';

export const STATUS_LABEL: Record<LineupStatus, string> = {
	empty: 'leer',
	carried: 'übernommen',
	confirmed: 'bestätigt'
};

const TEAMS: Team[] = ['home', 'guest'];

/** Teams that have a stored lineup in the set. */
export function filledSides(lineups: Lineup[], setNumber: number): Team[] {
	return TEAMS.filter((team) => lineupFor(lineups, setNumber, team).status !== 'empty');
}

/** The side choice to preselect: both when both are filled, else the one that is, else both. */
export function defaultSideChoice(lineups: Lineup[], setNumber: number): SideChoice {
	const filled = filledSides(lineups, setNumber);
	return filled.length === 1 ? filled[0] : 'both';
}

/** Teams a side choice stands for. */
export function sidesOf(choice: SideChoice): Team[] {
	return choice === 'both' ? TEAMS : [choice];
}

/** German one line text for a failed api call. */
export function errorText(result: Extract<ApiResult<unknown>, { ok: false }>): string {
	if (result.status === 0) return 'Keine Verbindung';
	if (result.status === 409) return 'Aufstellung fehlt oder ist schon bestätigt';
	if (result.status === 410) return 'Der Link ist abgelaufen';
	if (result.status === 404) return 'Nichts zum Übernehmen oder Spiel nicht gefunden';
	if (result.status === 400) return 'Eingabe ungültig';
	return 'Das hat nicht geklappt, bitte nochmals versuchen';
}

/** Carries the previous set into a set. Without overwrite a confirmed lineup is never replaced. */
export async function carryInto(
	api: LineupApi,
	setNumber: number,
	team: Team,
	rotate: number,
	overwrite: boolean
): Promise<ApiResult<Lineup>> {
	const result = await api.carry({ toSet: setNumber, team, rotate, overwrite });
	if (!result.ok) return { ...result, error: errorText(result) };
	return { ok: true, data: result.data.lineups[0] };
}

/** Same lineup row as far as a variant can tell: nothing to redraw, no draft to drop. */
export function keepIfUnchanged(cached: Lineup | null, next: Lineup): Lineup {
	return cached && lineupVersion(cached) === lineupVersion(next) ? cached : next;
}
