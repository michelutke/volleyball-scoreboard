import { SAMPLE_MATCH } from '$lib/lineup-sample.js';
import type { MatchState } from '$lib/types.js';

export const SAMPLE_MATCH_STATE: MatchState = {
	matchId: SAMPLE_MATCH.matchId,
	homeTeamName: SAMPLE_MATCH.homeTeamName,
	guestTeamName: SAMPLE_MATCH.guestTeamName,
	homeJerseyColor: SAMPLE_MATCH.homeJerseyColor,
	guestJerseyColor: SAMPLE_MATCH.guestJerseyColor,
	showJerseyColors: true,
	homePoints: 14,
	guestPoints: 11,
	homeSets: 1,
	guestSets: 0,
	currentSet: 2,
	setScores: [{ home: 25, guest: 21 }],
	serviceTeam: 'home',
	showSetScores: false,
	overlayBg: '#1a1a1a',
	overlayBg2: '#1a1a1a',
	overlayBgGradient: false,
	overlayText: '#ffffff',
	overlayRounded: false,
	overlayDivider: '#2a2a2a',
	overlaySatsBg: '#1a1a1a',
	overlaySetScoreBg: '#1a1a1a',
	homeTeamLogo: null,
	guestTeamLogo: null,
	scoreColor: '#1a1a1a',
	scoreColor2: '#1a1a1a',
	scoreColorGradient: false,
	designTemplateId: null,
	status: 'live'
};
