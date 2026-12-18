/** Public overlay path of a match. The token is what lets it show a private custom design. */
export function matchOverlayPath(matchId: number, overlayToken: string | null): string {
	return overlayToken ? `/matches/${matchId}/overlay?t=${overlayToken}` : `/matches/${matchId}/overlay`;
}
