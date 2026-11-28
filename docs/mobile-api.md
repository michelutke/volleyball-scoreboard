# Mobile Match API

Endpoints used by the Scorely Live app to list a club's matches, start one, hand out the guest scorer link and fetch the stream thumbnail. Added in PR #149 (thumbnails: see below).

## Authentication

Every request needs `Authorization: Bearer <access token>` from Keycloak. The token is verified by `verifyMobileToken` (`src/lib/server/mobile-auth.ts`), which returns `{ orgId, sub, roles }`.

- The token's `azp` must equal `MOBILE_CLIENT_ID` (default `scorely-mobile`). Tokens of the web client are rejected.
- Missing header, non-Bearer header or failed verification: 401 `{ "error": "Unauthorized" }`.
- No role check: every member of the org may list, start, share and renew (same as the web). `roles` is carried for later use.
- `/api/mobile/*` bypasses the web session check in `src/hooks.server.ts`, but the `/api/*` rate limit applies (100 requests per 60 s per IP, then 429).
- Every response carries `Cache-Control: no-store`.

## Endpoints

POST bodies are empty, except the thumbnail override (see Thumbnail). Do not send `application/x-www-form-urlencoded`, `multipart/form-data` or `text/plain`, because SvelteKit's CSRF protection blocks form content types.

| Endpoint | Success (always 200) | Errors |
|---|---|---|
| `GET /api/mobile/matches` | `{ orgName, matches: MatchItem[] }` | 401 |
| `POST /api/mobile/matches/{id}/start` | `MatchItem` | 401, 404, 409 |
| `POST /api/mobile/matches/{id}/share` | `{ controlUrl, overlayUrl }` | 401, 404, 409 |
| `POST /api/mobile/matches/{id}/share/renew` | `{ controlUrl, overlayUrl }` | 401, 404, 409 |
| `GET /api/mobile/matches/{id}/thumbnail` | `image/jpeg`, 1280 x 720 | 401, 402, 404 |
| `POST /api/mobile/matches/{id}/thumbnail` | `image/jpeg`, 1280 x 720 | 400, 401, 402, 404, 413 |
| `GET /api/mobile/thumbnail?title=...&scheduledAt=...` | `image/jpeg`, 1280 x 720 | 400, 401, 402 |
| `POST /api/mobile/thumbnail?title=...&scheduledAt=...` | `image/jpeg`, 1280 x 720 | 400, 401, 402, 413 |

- `GET /api/mobile/matches` first imports the upcoming matches from Swiss Volley, so the app never depends on someone opening the web app. See [Match import](#match-import).
- 404 `{ "error": "Match not found" }`: missing match, malformed id, or a match of another org.
- 409 `{ "error": "Match is finished" }`: start, share or renew on a finished match.

`MatchItem`:

```json
{
  "id": 42,
  "homeTeamName": "VBC Thun",
  "guestTeamName": "Volley Bern",
  "scheduledAt": "2026-10-18T17:00:00.000Z",
  "venue": "Lachen",
  "league": "2L",
  "status": "upcoming"
}
```

`scheduledAt`, `venue` and `league` may be null. `status` is `upcoming`, `live` or `finished`.

### List

- Runs `autoFinishStale(orgId)` first.
- Returns the org's `live` matches plus `upcoming` ones with `scheduledAt` null or no more than 12 hours in the past.
- Order: live first, then `scheduledAt` ascending, undated last. At most 50.
- `orgName` is the org setting `clubName` (empty string when unset).

### Start

`upcoming` becomes `live` (same `startMatch` as the web activate route). Starting a `live` match returns it unchanged.

### Share and renew

- Share returns the existing guest link or creates one. Concurrent calls get the same link.
- Renew always replaces the token, so the old link stops working.
- `controlUrl` is `{origin}/c/{token}`, `overlayUrl` is `{origin}/matches/{id}/overlay`.

### Thumbnail

Branded 1280 x 720 JPEG (quality 85, well under YouTube's 2 MB limit) for the YouTube broadcast of a match. Layout is the fixed Scorely template: the P1 Turn pattern (fully visible at the top, faded out at the vertical middle) whose top-right cell is the Scorely mark, the club photo (if any) below it, the club logo top left (max 240 x 96 px, no box), the title bottom left (its baseline aligned with the bottom of the lockup), the Scorely lockup bottom right and the club colour bar. There is no date, time or venue line and no LIVE badge. The club fills three slots in the web settings (`/settings`, section "Stream-Thumbnail"): background photo, club logo and the club colour (`accentColor`). Team names come from the match.

- `GET` renders the match with the club's slots. No photo gives the plain ink ground, no logo leaves the top left empty (the Scorely mark is always the pattern cell top right).
- `POST` takes the raw bytes of one override photo as body (`Content-Type: image/jpeg` or `image/png`, up to 5 MB) and returns the JPEG rendered with that photo instead of the club photo. The photo is not stored. The type is detected from the magic bytes, the header is not trusted.
- 400 `{ "error": ... }`: empty body or not a JPEG or PNG (SVG and WebP are rejected). 413: larger than 5 MB.
- 404 `{ "error": "Match not found" }`: unknown or malformed id, or a match of another org. 402: subscription inactive (same as every mobile route).
- Responses carry `Cache-Control: no-store`. Renders are cached in memory by input hash (32 entries).

#### Thumbnail without a match (planning a stream)

`GET` and `POST /api/mobile/thumbnail` render the same club template for a broadcast that has no Scorely match yet. The stream title replaces `HOME vs GUEST` as the headline, with the same sizes and shrink steps (104 px down to 56 px in 4 px steps), single line, case as typed, ellipsis when even 56 px does not fit.

- Query `title` (required): zero-width and other format characters are removed, then trimmed, 1 to 100 code points, else 400. The thumbnail typeface covers Latin script only: emoji are dropped from titles and team names when rendering.
- The title must stay left of the Scorely lockup, so it fits and ellipsizes against a width of 947 px.
- Query `scheduledAt` (optional): accepted for older app builds but ignored, any value (including an invalid one) is fine. The thumbnail shows no date.
- `POST` takes the raw bytes of one override photo as body, exactly like the match endpoint (JPEG or PNG, up to 5 MB, 24 MP, not stored): 400 for an invalid image, 413 above 5 MB.
- Club slots, auth, 401/402, `Cache-Control: no-store` and the render cache are shared with the match endpoint. There is no 404.

Web side (session auth, org scoped): `PUT`, `GET` and `DELETE /api/settings/images/{thumbnail_photo|club_logo}` (writes are admin only, stored in `org_images`) and `GET /api/settings/thumbnail-preview` (JPEG with the club's slots and the next upcoming match, or a sample match). Behind adapter-node the request body limit is `BODY_SIZE_LIMIT` (set to 6M in the Dockerfile so 5 MB images fit).

## Guest link lifecycle

- The guest scorer page `/c/{token}` and its API `/api/c/{token}` (score and timeout) work while the match is not finished.
- When a match becomes `finished`, `matches.finished_at` is set and the link keeps working for a 10 minute grace period (`GUEST_LINK_GRACE_MS` in `src/lib/server/auto-finish.ts`), so the guest can undo a wrong final point. Undo back to `live` clears `finished_at`.
- After the grace period the next guest access clears `control_token` and answers 410 ("Link nicht mehr gültig"). `autoFinishStale` also clears tokens of matches finished more than 10 minutes ago. A `finished` match with `finished_at` null (finished before this feature) counts as expired.
- A match without a score row (shared before start, or cancelled) answers 409 "Spiel hat noch nicht begonnen" instead of a dead link.

## Code map

| File | Responsibility |
|---|---|
| `src/lib/server/match-service.ts` | Org-scoped lookup, list, start, ensure and renew control token, `statusChange`, `getGuestMatch` |
| `src/lib/server/mobile-api.ts` | Bearer auth helper, `mobileJson`, error responses, `parseMatchId`, share URLs |
| `src/lib/server/mobile-auth.ts` | Keycloak token verification, `azp` check, org id and roles |
| `src/routes/api/mobile/matches/**` | The mobile endpoints |
| `src/routes/api/mobile/thumbnail/+server.ts` | Thumbnail for a title and planned start without a match |
| `src/lib/server/thumbnail/render.ts` | Satori and resvg renderer for the thumbnail template, fonts and brand SVGs under `fonts/` and `assets/` |
| `src/lib/server/thumbnail/service.ts` | Loads the club slots and match or title data, calls the renderer |
| `src/lib/server/org-images.ts` | Image kinds, upload validation (size, magic bytes) and `org_images` storage |
| `src/routes/c/[controlToken]/+error.svelte` | Expired and not started pages for guests |

## Related security fixes (same PR)

- The web control page `/matches/{id}/control` only loads matches of the caller's org.
- `POST /api/teams/{teamId}/matches` checks that the team belongs to the caller's org (404 otherwise).

## Known limitations

- The web control page ignores the 409 from "Freigabe-Link erstellen" on a finished match, so the button does nothing there.
- The manual curl checklist from the implementation plan (`docs/superpowers/plans/2026-10-14-mobile-match-api.md`, Task 8) has not been run yet.

## Match import

`GET /api/mobile/matches` calls `syncPinnedTeamMatches` (`src/lib/server/sync.ts`) before it reads the list.

- Teams: the org's pinned teams (setting `pinnedTeams`). When no team is pinned, all teams with a Swiss Volley id.
- Source: `GET https://api.volleyball.ch/indoor/games?includeCup=1&dateStart=...&dateEnd=...`. Both dates are always sent, because without `dateEnd` the API stops at the current date and returns no future games. (`/indoor/upcomingGames` only reaches until next Sunday.)
- Range: 12 hours back (`UPCOMING_LOOKBACK_MS`) until 8 weeks ahead (`SYNC_AHEAD_MS`). Games without a play date and games in the past are skipped, so a past game is never stored as upcoming.
- Throttle: once per team every 5 minutes (`sync-throttle.ts`, same key as the team page).
- Time limit: the endpoint waits at most 5 seconds (`SYNC_TIMEOUT_MS`), then answers with what the database has. The import finishes in the background.
- Failures (no API key, Swiss Volley down) are logged as `[sync] match sync failed orgId=... teamId=...` and never fail the endpoint.

The team page and the manual sync button in the web app use the same import.
