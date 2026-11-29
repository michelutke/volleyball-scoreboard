import type { Component } from 'svelte';
import type { ApiResult } from '$lib/lineup-client.js';
import type {
	Lineup,
	LineupInput,
	LineupMatchInfo,
	LineupShowPayload,
	RosterResult,
	Team
} from '$lib/types.js';

export interface LineupInputProps {
	setNumber: number;
	team: Team;
	teamName: string;
	/**
	 * Stored state, status 'empty' when none. The object is replaced only when `lineupVersion()`
	 * (set, team, status, save time) changes, never by a refresh that changed nothing for this
	 * lineup. A variant must keep unsaved input across refreshes and drop its draft only when
	 * `lineupVersion(lineup)` changes.
	 */
	lineup: Lineup;
	previous: Lineup | null; // same team, setNumber - 1, null in set 1 or when empty
	roster: RosterResult;
	saving: boolean;
	/** Saves and confirms. Resolves with the server result; on ok the card refreshes. */
	onSave: (input: LineupInput) => Promise<ApiResult<Lineup>>;
}

export interface LineupCarryProps extends LineupInputProps {
	match: LineupMatchInfo;
	Input: Component<LineupInputProps>;
	inputHasPositions: boolean;
	/**
	 * Carries the previous set of this team into this set, optionally rotated. The server refuses
	 * with a 409 result when this set is already confirmed, unless overwrite is true. Pass
	 * overwrite only after the user asked to replace a lineup that is not empty.
	 */
	onCarry: (rotate: number, overwrite?: boolean) => Promise<ApiResult<Lineup>>;
}

export interface LineupOverlayProps {
	show: LineupShowPayload;
	/** Id of the active scoreboard layout, for example 'classic' or 'kinetic'. */
	layoutId: string;
	frame: { width: number; height: number; orientation: 'landscape' | 'portrait' };
	/**
	 * Score bug rectangle in frame coordinates. Measured from the rendered scoreboard while it is
	 * on screen; an estimate from the URL when it is not (match not started, custom code overlay).
	 */
	bug: { x: number; y: number; width: number; height: number };
}

export interface LineupInputVariant {
	id: string;
	name: string;
	hasPositions: boolean;
	component: Component<LineupInputProps>;
}

export interface LineupCarryVariant {
	id: string;
	name: string;
	component: Component<LineupCarryProps>;
}

export interface LineupOverlayVariant {
	id: string;
	name: string;
	component: Component<LineupOverlayProps>;
}
