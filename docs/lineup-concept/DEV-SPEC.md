# Startaufstellung: development specification

Status: plan for proofs of concept. Nothing from this work is merged to `main` or deployed. The
owner compares the variants and decides later.

Read this file by its absolute path `/Users/miggi/miggisrc/scoring/docs/lineup-concept/DEV-SPEC.md`.
The folder `docs/lineup-concept/` is untracked on `main`, so it does not exist in a fresh worktree
until the base branch commits a copy (task B0). Visual source of truth is the Figma file named in
`FIGMA-BRIEF.md` (pages 01 to 05, later 06 "Runde 2 Empfehlung"). This spec decides behaviour,
data and wiring; Figma decides looks.

Where the code contradicts the original brief, this spec follows the code and says so in a
"Code says" note.

## 0. Overview

One base branch `feature/lineup-base` holds everything shared: data model, migration, service,
API for signed in scorers and guests, SSE, roster and fixture, the LineupCard host, the overlay
host, three variant registries with default variants, the `/dev/lineup` gallery and a seed script.
Fifteen proof of concept branches (`poc/lineup-<id>`) each add one variant folder on top of it.

The base is finished, reviewed and frozen before any variant branch is created. Later fixes to the
base reach variant branches by `git merge feature/lineup-base`, never by rebase.

Sample data used everywhere (copied from `FIGMA-BRIEF.md` so agents do not need it):

- Home VBC Thun: 1 Lea Brunner, 3 Nina Aeschlimann (captain), 5 Sara Zürcher, 7 Jana von Allmen,
  8 Mia Kaufmann, 9 Alina Wüthrich, 11 Elin Schneider-Oberholzer, 12 Noemi Gerber (libero),
  14 Lara Stucki, 15 Chiara Bieri, 17 Livia Moser, Fiona Hofer (no number).
  Set 1: I 9, II 3, III 7, IV 5, V 8, VI 11, libero 12.
- Guest Volley Bern: set 1: I 4, II 10, III 2, IV 13, V 6, VI 21, libero 18. Names when known
  (last names only): 4 Meier, 10 Keller, 2 Baumann, 13 Frei, 6 Graf, 21 Roth, 18 Suter.

Volleyball facts used by the code: seen from the own baseline facing the net, front row left to
right is IV III II, back row left to right is V VI I. Position I serves. Rotation is clockwise.
Up to two liberos, outside the six. Libero may not be captain. With the net vertical in the middle
and home on the left: home back column top to bottom V VI I, home front column IV III II; guest
front column top to bottom II III IV, guest back column I VI V.

## 1. Data model

### 1.1 Decision: new `lineups` table, not jsonb on `matches`

One row per match, set and team. Reasons:

- Two scorers (owner and guest) often edit home and guest at the same time. A jsonb column on
  `matches` needs read, modify, write of the whole object and loses one of two concurrent saves.
  Row upserts on a unique key do not.
- `status` and `updatedAt` per set and team come for free.
- `ON DELETE CASCADE` from `matches` like `scores` and `timeouts`.
- `matches` is already wide and every overlay and control load reads it; lineups are read only by
  the lineup API and the overlay show payload.

"Empty" is not stored: a missing row means `status: 'empty'`. Resetting a lineup deletes the row.

### 1.2 Shapes (add to `src/lib/types.ts`)

```ts
export type LineupStatus = 'empty' | 'carried' | 'confirmed';

/** One player slot. In `starters` the array index is the position: 0 = I ... 5 = VI. */
export interface LineupSlot { number: number | null; name: string | null; captain?: boolean }

export interface LineupInput {
	hasPositions: boolean; // true when the index of `starters` means position I to VI (direction B)
	starters: LineupSlot[]; // always exactly 6; an unused slot is { number: null, name: null }
	liberos: LineupSlot[]; // 0 to 2 entries, no empty entries
}

export interface Lineup extends LineupInput {
	setNumber: number; // 1 to 5
	team: Team;
	status: LineupStatus;
	updatedAt: string | null; // ISO, null when empty
}

export interface RosterPlayer {
	number: number | null;
	firstName: string | null;
	lastName: string | null;
	isCaptain: boolean;
	position: string | null;
}
export interface RosterResult {
	source: 'swissvolley' | 'fixture' | 'none';
	players: RosterPlayer[];
	message: string | null; // German hint when source is 'none'
}
export interface Rosters { home: RosterResult; guest: RosterResult }

/** Stored in matches.lineup_show. `sides` is ['home'], ['guest'] or ['home', 'guest'] in that order. */
export interface LineupShowStored { setNumber: number; sides: Team[]; until: string /* ISO, server clock */ }
/** remainingMs = until minus server now when the response or event was built. */
export interface LineupShowState extends LineupShowStored { remainingMs: number }

export interface LineupDisplaySlot {
	number: number | null;
	name: string | null; // full name as stored
	shortName: string | null; // overlayName(), section 5
	captain: boolean;
}
export interface LineupShowTeam {
	team: Team;
	teamName: string;
	jerseyColor: string;
	hasPositions: boolean;
	starters: LineupDisplaySlot[]; // exactly 6, index = position
	liberos: LineupDisplaySlot[];
}
export interface LineupShowPayload { setNumber: number; until: string; remainingMs: number; teams: LineupShowTeam[] /* home first */ }

/** What the LineupCard needs from either control page. */
export interface LineupMatchInfo {
	matchId: number;
	homeTeamName: string;
	guestTeamName: string;
	homeJerseyColor: string;
	guestJerseyColor: string;
	status: MatchStatus;
	currentSet: number; // 1 before the start
	inSetBreak: boolean; // isSetBreak() from scoreboards/state.ts, false before the start
}
```

Direction A saves `hasPositions: false` (order is entry order, meaningless). Direction B saves
`hasPositions: true`. Every overlay must render a lineup with `hasPositions: false` as a list, even
a B overlay.

### 1.3 Drizzle schema (`src/lib/server/db/schema.ts`)

Add `uniqueIndex` to the `drizzle-orm/pg-core` import. Use a relative type import, because
drizzle-kit does not resolve `$lib` (type imports are erased).

```ts
import type { LineupSlot, LineupShowStored } from '../../types.js';

// in matches, after scoreboardOptions:
	lineupShow: jsonb('lineup_show').$type<LineupShowStored>(),

export const lineups = pgTable('lineups', {
	id: serial('id').primaryKey(),
	matchId: integer('match_id')
		.notNull()
		.references(() => matches.id, { onDelete: 'cascade' }),
	setNumber: integer('set_number').notNull(),
	team: text('team', { enum: ['home', 'guest'] }).notNull(),
	hasPositions: boolean('has_positions').notNull().default(false),
	starters: jsonb('starters').$type<LineupSlot[]>().notNull().default('[]'),
	liberos: jsonb('liberos').$type<LineupSlot[]>().notNull().default('[]'),
	status: text('status', { enum: ['carried', 'confirmed'] }).notNull(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, (t) => [uniqueIndex('lineups_match_set_team_idx').on(t.matchId, t.setNumber, t.team)]);
```

### 1.4 Overlay visibility: timestamp plus payload, not a boolean

Decision: `matches.lineup_show` jsonb `{ setNumber, sides, until }`, null when hidden.

- A boolean stays true forever when the scorer's phone loses network before "Ausblenden". The
  overlay must hide by itself, so the end time is part of the state.
- The overlay page can reload mid show (OBS refresh, mobile WebView restart). Its server load and
  the SSE connect snapshot both rebuild the payload from the row, so the panel reappears with the
  remaining time.
- Clocks of capture devices are not trusted. Every response and event carries `remainingMs`
  computed on the server. The overlay hides after `remainingMs` measured from when it received
  the data with its own `setTimeout`. `until` is informational.
- The server never runs a timer. After `until` the row is treated as hidden (`getActiveShow`
  returns null); the column is cleared on the next hide or show.
- Capture runs at 5 to 15 fps, so a show shorter than 5 s is useless: `durationSec` is 5 to 120,
  default 20.

Code says: overlay pages render nothing before the first `scores` row (`loadMatchOverlayData`
returns `match: null`). The lineup layer is therefore rendered outside `{#if match}`, and a show
works before the match is started. This is intended: set 1 lineup is shown before the first serve.

### 1.5 Migration

This repo keeps hand-checked SQL per migration plus a README (see `drizzle/0008_README.md`,
`drizzle/0009_README.md`). Production does not auto-migrate on Coolify.

1. `npx drizzle-kit generate --name lineups` creates `drizzle/0010_lineups.sql`, the snapshot
   `drizzle/meta/0010_snapshot.json` and the journal entry. Do not hand-write the journal.
2. Edit the generated SQL to be idempotent like 0008 and 0009: `CREATE TABLE IF NOT EXISTS
   "lineups"`, the foreign key inside `DO $$ BEGIN ... EXCEPTION WHEN duplicate_object THEN null;
   END $$;`, `CREATE UNIQUE INDEX IF NOT EXISTS "lineups_match_set_team_idx"`, and
   `ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "lineup_show" jsonb;`. Keep the
   `--> statement-breakpoint` lines.
3. Add `drizzle/0010_README.md` in the style of 0009 (what it adds, `psql "$DATABASE_URL" -f
   drizzle/0010_lineups.sql`, Status: "Not applied on prod. Proof of concept only.").
4. Apply locally (section 8.3). Code says: the README claims `npm run dev` runs migrations; it does
   not (`dev` is plain `vite dev`, only the Docker `CMD` runs `migrate.mjs`). CONTRIBUTING uses
   `drizzle-kit push`. A local DB created by `push` has no migration journal, so `migrate.mjs`
   could try to replay 0000. Apply the single SQL file with psql instead; it is idempotent.

Variant branches never add migrations. All worktrees share one local Postgres.

## 2. Roster source

### 2.1 `getTeamRoster` in `src/lib/server/swiss-volley.ts`

```ts
/** Roster of a Swiss Volley team. Every field of the response may be null or missing. */
export async function getTeamRoster(orgId: string, swissVolleyTeamId: string): Promise<RosterPlayer[]> {
	const raw = await apiFetch<unknown>(`/indoor/teams/${encodeURIComponent(swissVolleyTeamId)}`, orgId);
	return toRosterPlayers(raw);
}
```

Cached by `apiFetch` (LRU, 5 minutes, key `${orgId}:${path}`) like the other calls.
`toRosterPlayers(raw: unknown): RosterPlayer[]` lives in `src/lib/lineup.ts` (pure, testable):

- Accepts `{ players: [...] }`; anything else returns `[]`.
- `number`: integer from number or numeric string, else null. `firstName`, `lastName`,
  `position`: trimmed string or null (empty string becomes null). `isCaptain`: `=== true`.
  `image` is ignored.
- Drops players with no number and no name. Sorts by number ascending, players without number
  last, then by last name.

### 2.2 Which team id per side

Code says: home is not always the club's own team. `syncMatches` (`src/lib/server/sync.ts`)
imports games where the own team is home or away and copies `game.teams.home.caption` into
`homeTeamName`. So the match's home side is the Swiss Volley game's home side.

Code says: there is no single game endpoint in `swiss-volley.ts`. Find the game with the existing
calls, do not invent a route:

```ts
// src/lib/server/lineup.ts
async function findSwissVolleyGame(orgId: string, match: MatchRow): Promise<SVGame | null>
```

- No `swissVolleyMatchId`: null.
- With `scheduledAt`: `getGames(orgId, scheduledAt minus 1 day, scheduledAt plus 1 day)`, else
  `getUpcomingGames(orgId)`. Pick `String(game.gameId) === match.swissVolleyMatchId`.

`getRosters(match: MatchRow): Promise<Rosters>`:

1. Game found: home uses `game.teams.home.teamId`, guest uses `game.teams.away.teamId`. Both are
   fetched with `getTeamRoster`; the opponent's may fail (API key may not read other clubs).
2. No game: the own team id (`teams.swissVolleyTeamId` of `match.teamId`) goes to `home` (manual
   matches default to own club as "Heim"), guest is `none`.
3. Each fetch runs with an 8 s timeout (`Promise.race` in the service; `apiFetch` itself has no
   timeout and is not changed). Any error gives `{ source: 'none', players: [], message:
   'Kader nicht verfügbar, Nummern von Hand eingeben' }` and is logged once with
   `[lineup] roster failed orgId=.. matchId=.. side=..: <message>`.
4. Failures are cached for 5 minutes in a separate LRU in `lineup.ts` (key
   `${orgId}:${svTeamId}`), because `apiFetch` caches only successes and the card fetches on
   every mount.

Manual entry (number, optional name) is a full path. No variant may require a roster.

### 2.3 Dev fixture (offline work)

`src/lib/lineup-sample.ts` (shared, no server imports) exports the sample data of section 0:
`SAMPLE_ROSTERS: Rosters` (source `'fixture'`), `SAMPLE_LINEUPS_SET1: Lineup[]` (both teams,
confirmed, `hasPositions: true`), `SAMPLE_SHOW_PAYLOAD: LineupShowPayload`, `SAMPLE_MATCH:
LineupMatchInfo`. Home players: positions null except Noemi Gerber `'Libero'`; Nina Aeschlimann
`isCaptain: true`; Fiona Hofer `number: null`. Guest players: `firstName: null`, last names only.

`getRosters` returns `SAMPLE_ROSTERS` when `dev` (`$app/environment`) is true and either
`env.LINEUP_ROSTER_FIXTURE === '1'` or no Swiss Volley key is configured (the
`'Swiss Volley API key not configured'` error). In a production build `dev` is the constant
`false`, so the fixture can never be served there. Add `LINEUP_ROSTER_FIXTURE=` with a comment to
`.env.example`.

## 3. API

### 3.1 Routes

All bodies and responses are JSON. Errors use the existing shape `{ error: string }`, plus
`issues` for validation errors. `[setNumber]` is 1 to 5, `[team]` is `home` or `guest`.

| Method | Signed in path | Guest path | Body | 200 response |
|---|---|---|---|---|
| GET | `/api/matches/[matchId]/lineup` | `/api/c/[controlToken]/lineup` | | `{ currentSet, lineups: Lineup[], show: LineupShowState \| null }` |
| PUT | `.../lineup/[setNumber]/[team]` | same | `LineupInput` | `Lineup` (status `confirmed`) |
| DELETE | `.../lineup/[setNumber]/[team]` | same | | `Lineup` (status `empty`) |
| POST | `.../lineup/carry` | same | `LineupCarryBody` | `{ lineups: Lineup[], skipped: Team[] }` |
| POST | `.../lineup/show` | same | `LineupShowBody` | `{ show: LineupShowState }` |
| DELETE | `.../lineup/show` | same | | `{ show: null }` |
| GET | `.../lineup/rosters` | same | | `Rosters` |

`lineups` in GET contains only stored rows; the client fills gaps with `lineupFor()` (section 5).
`currentSet` is the latest `scores.currentSet`, or 1 without a scores row.

Status codes:

| Code | When |
|---|---|
| 400 | zod failure (`{ error: 'Invalid input' }`), validation errors (`{ error: 'Invalid lineup', issues }`), rotate on a lineup without positions (`{ error: 'Rotation needs positions' }`) |
| 401/307 | signed in routes without session (handled by `hooks.server.ts`, unchanged) |
| 404 | match not in caller's org, unknown or replaced guest token, carry source set empty (`{ error: 'Nothing to carry' }`) |
| 409 | carry onto a `confirmed` lineup without `overwrite: true` (`{ error: 'Lineup already confirmed' }`); show of an empty lineup (`{ error: 'Lineup empty', sides }`) |
| 410 | guest link expired (`getGuestMatch` returns `'expired'`) |

### 3.2 Zod schemas (append to `src/lib/server/validation.ts`)

```ts
const lineupSlotSchema = z.object({
	number: z.number().int().min(0).max(99).nullable(),
	name: z.string().trim().max(60).nullable().transform((v) => (v === '' ? null : v)),
	captain: z.boolean().optional()
});

export const lineupInputSchema = z.object({
	hasPositions: z.boolean(),
	starters: z.array(lineupSlotSchema).length(6),
	liberos: z.array(lineupSlotSchema).max(2)
});

export const lineupParamsSchema = z.object({
	setNumber: z.coerce.number().int().min(1).max(5),
	team: teamEnum
});

export const lineupCarrySchema = z.object({
	toSet: z.number().int().min(2).max(5),
	fromSet: z.number().int().min(1).max(4).optional(), // default toSet - 1
	team: z.enum(['home', 'guest', 'both']),
	rotate: z.number().int().min(0).max(5).default(0),
	overwrite: z.boolean().default(false)
});

export const lineupShowSchema = z.object({
	setNumber: z.number().int().min(1).max(5),
	sides: z.array(teamEnum).min(1).max(2).refine((s) => new Set(s).size === s.length),
	durationSec: z.number().int().min(5).max(120).default(20)
});
```

Types exported from `validation.ts`: `LineupCarryParsed = z.output<typeof lineupCarrySchema>`,
`LineupShowParsed = z.output<typeof lineupShowSchema>`. The request bodies `LineupCarryBody` and
`LineupShowBody` (defaults optional) are plain types in `src/lib/types.ts` for the client.

Semantic rules (after zod, in `validateLineup`, section 5): every starter slot has a number or a
name; no number twice across starters and liberos; at most one captain; no captain among liberos;
liberos with neither number nor name are dropped before validation.

### 3.3 Carry over and rotation

`POST .../lineup/carry` copies the lineup of `fromSet` (default `toSet - 1`) into `toSet` with
status `carried`, for one team or both. A team whose source is empty is listed in `skipped`; when
all requested teams are skipped the answer is 404. A team whose target is `confirmed` and
`overwrite` is false makes the whole request 409 and nothing is written.

Rotation by `n` (0 to 5) is clockwise, the direction players rotate when their team wins the
serve back: the player at II moves to I, I to VI, VI to V, V to IV, IV to III, III to II.

```
rotated[i] = original[(i + n) % 6]      // index 0 = I ... 5 = VI
```

Example with home set 1 (I 9, II 3, III 7, IV 5, V 8, VI 11), `rotate: 1`:
I 3, II 7, III 5, IV 8, V 11, VI 9. With `rotate: 2`: I 7, II 5, III 8, IV 11, V 9, VI 3.
Liberos and captain flags are copied unchanged. Rotating a lineup with `hasPositions: false`
answers 400.

### 3.4 Auth and the guest change

Signed in: the routes are under `/api/matches/`, not public, so `hooks.server.ts` already requires
a session and applies the 100 per minute rate limit. Handlers resolve the match with
`getOrgMatch(locals.orgId, matchId)` (404 for other orgs). Guests: `/api/c/` is public in
`hooks.server.ts` (`SHARE_CONTROL`); handlers resolve with `getGuestMatch(controlToken)` (404,
410). Both families call the same service functions through handler factories in
`src/lib/server/lineup-routes.ts`:

```ts
export type MatchResolver = (event: RequestEvent) => Promise<MatchRow | Response>;
export const orgMatchResolver: MatchResolver;   // parses params.matchId, getOrgMatch
export const guestMatchResolver: MatchResolver; // getGuestMatch(params.controlToken)
export function lineupListHandlers(resolve: MatchResolver): { GET: RequestHandler };
export function lineupItemHandlers(resolve: MatchResolver): { PUT: RequestHandler; DELETE: RequestHandler };
export function lineupCarryHandlers(resolve: MatchResolver): { POST: RequestHandler };
export function lineupShowHandlers(resolve: MatchResolver): { POST: RequestHandler; DELETE: RequestHandler };
export function lineupRosterHandlers(resolve: MatchResolver): { GET: RequestHandler };
```

Each route file is two lines, for example
`src/routes/api/c/[controlToken]/lineup/[setNumber]/[team]/+server.ts`:

```ts
import { guestMatchResolver, lineupItemHandlers } from '$lib/server/lineup-routes.js';
export const { PUT, DELETE } = lineupItemHandlers(guestMatchResolver);
```

Route files (10): under both `src/routes/api/matches/[matchId]/lineup/` and
`src/routes/api/c/[controlToken]/lineup/`: `+server.ts`, `[setNumber]/[team]/+server.ts`,
`carry/+server.ts`, `show/+server.ts`, `rosters/+server.ts`. `carry` and `show` are one segment
deep, `[setNumber]/[team]` two, so the routes do not collide.

Code says: guests get 409 everywhere before the first `scores` row: the page load
(`src/routes/c/[controlToken]/+page.server.ts`, `error(409, 'Spiel hat noch nicht begonnen')`),
`PUT /api/c/[controlToken]` and the timeout route. The signed in control page load answers 404
(`error(404, 'Score not found')`). Required changes:

1. The lineup handlers never read `scores` except for `currentSet` (default 1). They work for
   `upcoming`, `live` and `finished` within the grace period.
2. `src/routes/c/[controlToken]/+page.server.ts`: when there is no score row, return
   `{ controlToken, preMatch: LineupMatchInfo, activeMatch: null, timeouts: { home: 0, guest: 0 },
   scoreHistory: [], timeoutHistory: [], overlayDesign }` instead of throwing. With a score row
   return the same as today plus `preMatch: null`. The page renders a pre-match screen (title, team
   names, "Das Spiel hat noch nicht begonnen.", LineupCard) when `data.preMatch` is set.
3. Must stay forbidden for guests before the start: `PUT /api/c/[controlToken]` (409 stays), the
   timeout routes (409 stays), starting the match (no guest route exists, none is added), renewing
   the token, match settings and design. Update the 409 test in `page.server.test.ts` to expect
   `preMatch` instead, and add a test that `PUT /api/c/tok-1` still answers 409 without a score.
4. Same for signed in scorers, `src/routes/matches/[matchId]/control/+page.server.ts`: without a
   score row return `activeMatch: null`, `preMatch`, empty histories and zero timeouts instead of
   the 404. In `+page.svelte` the existing `{#if !match}` branch shows, when `data.preMatch` is set,
   the LineupCard and a button "Scoring starten" (`POST /api/matches/{id}/activate`, then
   `invalidateAll()`); otherwise the old "Match nicht gefunden" text.
5. To reach that page before the start, add a secondary `KButton` "Aufstellung" linking to
   `/matches/{id}/control` next to "Scoring starten" for `upcoming` rows in
   `src/routes/(app)/teams/[teamId]/+page.svelte` and `src/routes/(app)/dashboard/+page.svelte`.

Code says: the web control page creates the guest link through the score action route, which
needs a score row. Before the start a guest link exists only when the mobile app created it
(`POST /api/mobile/matches/{id}/share`, `ensureControlToken`) or the seed script set one. This is
not changed here; it is open question 4.

## 4. SSE

Add to the `SSEEvent` union in `src/lib/types.ts`:

```ts
	| { type: 'lineup'; data: { setNumber: number; team: Team; status: LineupStatus } }
	| { type: 'lineupShow'; data: LineupShowPayload | null }
```

Code says: `/api/matches/[matchId]/stream` is public (no auth, only the match id). Player names
must not go there before they are shown, so `lineup` carries no names; it only says "this lineup
changed". Only the shown lineup travels on the stream, inside `lineupShow`.

When emitted (all from `src/lib/server/lineup.ts` via `matchSSEEmitter.emit`):

| Event | When |
|---|---|
| `lineup` | after save, reset, and once per written team on carry |
| `lineupShow` with payload | after show; after save or reset of a lineup that is part of an active show (same `until`, new `remainingMs`) |
| `lineupShow` with `null` | after hide; after reset makes every shown side empty |

The stream route (`src/routes/api/matches/[matchId]/stream/+server.ts`) adds to its connect
snapshot, always, also without a score row: `{ type: 'lineupShow', data: await
getActiveShowPayload(match) }`. Sending `null` too makes a client that missed a hide while
disconnected hide again.

Consumers:

- Overlay pages (`src/routes/matches/[matchId]/overlay/+page.svelte`,
  `src/routes/overlay/[slug]/+page.svelte`): their `handleEvent` passes every event to the
  `LineupOverlayController` (section 6.4). `loadMatchOverlayData` (`src/lib/server/overlay-data.ts`)
  returns `lineupShow: LineupShowPayload | null` in every branch (null only when the match does
  not exist); `MatchOverlayData` gets the field; the slug page's `EMPTY` gets `lineupShow: null`.
- Control pages. Code says: neither `/matches/[matchId]/control` nor `/c/[controlToken]` listens
  to SSE today. The LineupCard opens its own `openMatchStream(match.matchId, ...)` from
  `src/lib/match-stream.ts` on mount and closes it on destroy. On `lineup` it refetches
  `GET .../lineup` (debounced 300 ms); on `lineupShow` it updates the show countdown. It never
  reads names from the stream.

Overlay rendering rules (from `docs/scoreboard-layouts.md`): capture runs at 5 to 15 fps and the
software mode forces `animation: none`. The visible state is plain CSS with no animation and no
`transition`; motion may only lead into it (Svelte `in:` transitions, max 420 ms, the existing
`slideOut` from `scoreboards/transitions.ts` is fine). Never use `animation-fill-mode: forwards`
to reach the visible state. Nothing blinks. Hiding removes the element; an `out:` transition is
optional and may be skipped by capture.

## 5. Modules and helpers

### 5.1 `src/lib/lineup.ts` (pure, shared by client and server)

```ts
export const POSITION_LABELS = ['I', 'II', 'III', 'IV', 'V', 'VI'] as const;
export const MAX_LIBEROS = 2;

export function emptySlot(): LineupSlot;
export function emptyLineup(setNumber: number, team: Team): Lineup; // 6 empty starters, status 'empty'
export function lineupFor(lineups: Lineup[], setNumber: number, team: Team): Lineup;
export function normalizeLineupInput(input: LineupInput): LineupInput; // trim, '' to null, drop empty liberos
export function isSlotFilled(slot: LineupSlot): boolean; // number !== null or name !== null
export function findDuplicateNumbers(input: LineupInput): number[];
export type LineupIssue =
	| { code: 'incomplete'; index: number }
	| { code: 'duplicate_number'; number: number }
	| { code: 'too_many_captains' }
	| { code: 'libero_captain'; index: number }
	| { code: 'too_many_liberos' };
export function validateLineup(input: LineupInput): LineupIssue[]; // [] means valid
export function rotateStarters(starters: LineupSlot[], n: number): LineupSlot[]; // section 3.3
export function swapStarters(starters: LineupSlot[], a: number, b: number): LineupSlot[];
export function carryOver(from: Lineup, toSet: number, rotate: number): Lineup; // status 'carried'
export function resolveFromRoster(input: LineupInput, roster: RosterPlayer[]): LineupInput;
export function rosterFullName(player: RosterPlayer): string | null;
export function lastNameOf(name: string | null): string | null;
export function overlayName(name: string | null, maxLength?: number): string | null; // default 12
export function toDisplaySlot(slot: LineupSlot): LineupDisplaySlot;
export function toRosterPlayers(raw: unknown): RosterPlayer[];
export type CourtSide = 'left' | 'right' | 'bottom';
export function courtCells(side: CourtSide): { index: number; column: number; row: number }[];
export const ISSUE_TEXT: Record<LineupIssue['code'], string>; // German, Swiss spelling
```

Rules:

- `resolveFromRoster`: for every slot with a number and `name === null`, set `name` to
  `rosterFullName` of the roster player with that number; set `captain: true` where the roster
  says `isCaptain` and no slot is captain yet; never overwrite a typed name.
- `rosterFullName`: `"firstName lastName"`, or whichever exists, or null.
- `lastNameOf`: trimmed name; one word returns it; more words return everything after the first
  word (`"Jana von Allmen"` gives `"von Allmen"`, `"Meier"` gives `"Meier"`).
- `overlayName(name, max = 12)`: `lastNameOf(name)`; if longer than `max` and hyphenated, the part
  before the first hyphen (`"Elin Schneider-Oberholzer"` gives `"Schneider"`); if still longer,
  returned unchanged. Never cut with an ellipsis; layouts must size for it.
- `courtCells('left')` (home on a full court, net on the right): column 0 is the back column,
  rows top to bottom V VI I; column 1 at the net IV III II. `courtCells('right')` (guest): column 0
  at the net II III IV, column 1 back I VI V. `courtCells('bottom')` (one team seen from its own
  baseline, net on top): row 0 IV III II, row 1 V VI I.
- `ISSUE_TEXT`: `incomplete` "Position {n} fehlt", `duplicate_number` "Nummer {n} doppelt",
  `too_many_captains` "Nur ein Captain erlaubt", `libero_captain` "Libero kann nicht Captain sein",
  `too_many_liberos` "Höchstens zwei Liberos". The UI fills `{n}`.

Tests `src/lib/lineup.test.ts` (names follow the repo style of `it('...')` sentences):

- `rotateStarters`: n 0 identity; n 1 and n 2 give the section 3.3 results; n 6 equals n 0;
  original array not mutated.
- `carryOver`: status `carried`, setNumber changed, liberos copied, rotation applied.
- `validateLineup`: sample set 1 valid; Fiona Hofer by name without number valid; empty slot gives
  `incomplete` with index; 9 twice gives `duplicate_number`; libero 9 when starter 9 gives
  `duplicate_number`; two captains; captain libero.
- `findDuplicateNumbers`: none, one, ignores nulls.
- `normalizeLineupInput`: trims, `''` to null, drops empty libero.
- `resolveFromRoster`: 9 resolves to "Alina Wüthrich"; typed name kept; unknown number stays null;
  captain from roster.
- `lastNameOf` and `overlayName`: "Elin Schneider-Oberholzer" (max 12 gives "Schneider", max 30
  gives "Schneider-Oberholzer"), "Jana von Allmen", "Meier", null, "  ".
- `toRosterPlayers`: null, `{}`, `{ players: null }`, string numbers, missing names, sorting,
  dropping empty players.
- `courtCells`: the three layouts match the facts in section 0.

### 5.2 `src/lib/server/lineup.ts` (service)

```ts
export async function getLineups(matchId: number): Promise<Lineup[]>;
export async function getCurrentSet(matchId: number): Promise<number>; // latest scores row, else 1
export async function saveLineup(match: MatchRow, setNumber: number, team: Team, input: LineupInput): Promise<ServiceResult<Lineup>>;
export async function resetLineup(match: MatchRow, setNumber: number, team: Team): Promise<Lineup>;
export async function carryLineups(match: MatchRow, body: LineupCarryParsed): Promise<ServiceResult<{ lineups: Lineup[]; skipped: Team[] }>>;
export async function showLineup(match: MatchRow, body: LineupShowParsed, now?: Date): Promise<ServiceResult<LineupShowState>>;
export async function hideLineup(match: MatchRow): Promise<void>;
export function getActiveShow(match: MatchRow, now?: Date): LineupShowState | null;
export async function getActiveShowPayload(match: MatchRow, now?: Date): Promise<LineupShowPayload | null>;
export async function getRosters(match: MatchRow): Promise<Rosters>;

export type ServiceResult<T> =
	| { ok: true; data: T }
	| { ok: false; status: 400 | 404 | 409; error: string; issues?: LineupIssue[]; sides?: Team[] };
```

- `saveLineup`: `normalizeLineupInput`, `validateLineup` (400 with issues), upsert with
  `db.insert(lineups).values(...).onConflictDoUpdate({ target: [lineups.matchId,
  lineups.setNumber, lineups.team], set: {...} })`, status `confirmed`, `updatedAt: now`. Emits
  `lineup`, then `lineupShow` if this set and team is shown.
- `carryLineups`: reads sources and targets, decides 404/409 before writing, writes with the same
  upsert, emits one `lineup` per written team.
- `showLineup`: 409 if any side has no row; writes `matches.lineupShow = { setNumber, sides
  (sorted home first), until: now + durationSec }`; emits `lineupShow` with the payload; returns
  the state.
- `hideLineup`: sets `lineupShow` to null, emits `lineupShow` null. Idempotent.
- `getActiveShowPayload`: null when `getActiveShow` is null; else loads the shown rows, team names
  and jersey colours from `match`, maps slots with `toDisplaySlot`.

Tests `src/lib/server/lineup.test.ts`, mocking `$lib/server/db/index.js` and
`$lib/server/sse.js` with `vi.hoisted` like `src/routes/api/c/[controlToken]/server.test.ts`:
save valid emits `lineup`; save invalid returns 400 and writes nothing; save of a shown lineup
emits `lineupShow`; carry 404 when source empty; carry 409 on confirmed without overwrite and no
write; carry both with one side empty returns `skipped`; carry with rotate on `hasPositions:
false` returns 400; show 409 on empty side; show stores `until` = now + duration; `getActiveShow`
null after `until`; hide emits null; `getRosters` falls back to `none` on fetch error, uses the
game's home and away team ids, uses the own team as home without game, uses the fixture in dev
with the flag (mock `$app/environment`).

Tests for the handler factories: `src/lib/server/lineup-routes.test.ts` with mocked service:
400 on bad params and body, 404 and 410 from the guest resolver, 404 for another org, guest PUT
works for an `upcoming` match without score row.

### 5.3 `src/lib/lineup-client.ts` (browser)

```ts
export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string; issues?: LineupIssue[] };

export interface LineupApi {
	load(): Promise<ApiResult<{ currentSet: number; lineups: Lineup[]; show: LineupShowState | null }>>;
	rosters(): Promise<ApiResult<Rosters>>;
	save(setNumber: number, team: Team, input: LineupInput): Promise<ApiResult<Lineup>>;
	reset(setNumber: number, team: Team): Promise<ApiResult<Lineup>>;
	carry(body: LineupCarryBody): Promise<ApiResult<{ lineups: Lineup[]; skipped: Team[] }>>;
	show(body: LineupShowBody): Promise<ApiResult<{ show: LineupShowState }>>;
	hide(): Promise<ApiResult<{ show: null }>>;
}

/** base is '/api/matches/12/lineup' or '/api/c/<token>/lineup'. */
export function createHttpLineupApi(base: string, fetchFn?: typeof fetch): LineupApi;
/** In-memory implementation with the same rules (uses lineup.ts), for /dev/lineup and tests. */
export function createMemoryLineupApi(seed: { lineups: Lineup[]; rosters: Rosters; currentSet: number }): LineupApi;
```

`LineupCarryBody` and `LineupShowBody` are re-declared as plain types in `src/lib/types.ts` so the
client does not import server code. Tests `src/lib/lineup-client.test.ts`: http api builds the
right URLs, methods and bodies with a fake `fetchFn`, maps non-2xx to `ok: false`; memory api
rejects invalid input, carries with rotation, refuses show of empty.

## 6. UI integration

### 6.1 Folder layout

```
src/lib/components/lineup/
  LineupCard.svelte, LineupVariantSwitcher.svelte, LineupOverlayHost.svelte,
  overlay-controller.svelte.ts, registry.ts, types.ts           base only
  input/index.ts, carry/index.ts, overlay/index.ts              registries, base only
  <kind>/variants/default/                                      base default variants
  <kind>/variants/<id>/                                         one folder per proof of concept
```

Registries discover variants with `import.meta.glob`, so adding a variant edits no shared file and
fifteen branches can later be merged without conflicts:

```ts
// src/lib/components/lineup/input/index.ts
import type { LineupInputVariant } from '../types.js';

const modules = import.meta.glob<{ variant: LineupInputVariant }>('./variants/*/index.ts', { eager: true });

export const LINEUP_INPUT_VARIANTS: LineupInputVariant[] = Object.values(modules)
	.map((m) => m.variant)
	.sort((a, b) => (a.id === 'default' ? -1 : b.id === 'default' ? 1 : a.id.localeCompare(b.id)));
```

`carry/index.ts` and `overlay/index.ts` are identical with their own types.

```ts
// src/lib/components/lineup/registry.ts
export function pickVariant<T extends { id: string }>(list: T[], requested: string | null, isDev: boolean): T {
	const fallback = list.find((v) => v.id === 'default') ?? list[0];
	if (!isDev || !requested) return fallback;
	return list.find((v) => v.id === requested.toLowerCase()) ?? fallback;
}
```

URL parameters, honoured only when `dev` is true: `?lineupInput=a2`, `?lineupCarry=c1` on the
control pages, `?lineupOverlay=oa1` on the overlay pages, `?noanim=1` on the overlay pages (host
injects `* { animation: none !important; transition: none !important; }` to check the static end
state like the capture does).

### 6.2 Variant types (`src/lib/components/lineup/types.ts`)

```ts
import type { Component } from 'svelte';

export interface LineupInputProps {
	setNumber: number;
	team: Team;
	teamName: string;
	lineup: Lineup; // stored state, status 'empty' when none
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
	/** Carries previous set of this team into this set (overwrite true), optional rotation. */
	onCarry: (rotate: number) => Promise<ApiResult<Lineup>>;
}

export interface LineupOverlayProps {
	show: LineupShowPayload;
	frame: { width: number; height: number; orientation: 'landscape' | 'portrait' };
	/** Score bug rectangle in frame coordinates, measured live (section 6.4). */
	bug: { x: number; y: number; width: number; height: number };
}

export interface LineupInputVariant { id: string; name: string; hasPositions: boolean; component: Component<LineupInputProps> }
export interface LineupCarryVariant { id: string; name: string; component: Component<LineupCarryProps> }
export interface LineupOverlayVariant { id: string; name: string; component: Component<LineupOverlayProps> }
```

A variant registers itself in `variants/<id>/index.ts`:

```ts
import Component from './A1RosterTap.svelte';
import type { LineupInputVariant } from '../../../types.js';

export const variant: LineupInputVariant = {
	id: 'a1',
	name: 'A1 Aus Kader tippen',
	hasPositions: false,
	component: Component as unknown as LineupInputVariant['component']
};
```

### 6.3 LineupCard (`LineupCard.svelte`)

Props: `{ match: LineupMatchInfo; api: LineupApi }`. Deviation from the brief ("props: match,
rosters, lineups, callbacks"): the card fetches lineups and rosters itself on mount, so neither
page load waits for the Swiss Volley API and each page adds exactly one line. Variants still get
rosters, lineups and callbacks as props.

Behaviour (German copy, Swiss spelling, no middle dots, no dashes as separators):

- Card frame like the other control cards (`card col-span-full`, `card-header` with
  `<h2>Startaufstellung</h2>`, `card-body`).
- Set selector 1 to 5, default `match.currentSet`; team tabs "Heim" and "Gast" with team names
  and a status chip each: "leer", "übernommen", "bestätigt".
- Body: the selected carry variant, which renders the selected input variant.
- Footer, owned by the card: "Im Stream zeigen" with choice Heim, Gast, Beide (default Beide when
  both have a lineup for the set), duration 20 s; while shown a countdown "Sichtbar noch 14 s"
  and "Ausblenden". Errors from the API show as one line of text under the footer.
- Opens `openMatchStream` (section 4). Refetches on `lineup`; uses `remainingMs` from
  `lineupShow`.
- In dev only: `LineupVariantSwitcher` at the bottom: three selects (input, carry, overlay) that
  change the URL with `goto(url, { replaceState: true, noScroll: true, keepFocus: true })`, and a
  link "Overlay öffnen" to `/matches/{matchId}/overlay?lineupOverlay=<id>`.

Wiring, done once in the base:

- `src/routes/matches/[matchId]/control/+page.svelte`: below the Scoring card, and inside the
  pre-match branch:
  `<LineupCard match={toLineupMatchInfo(match)} api={lineupApi} />` with
  `const lineupApi = createHttpLineupApi(\`/api/matches/${matchId}/lineup\`)`.
- `src/routes/c/[controlToken]/+page.svelte`: same with `/api/c/${controlToken}/lineup`.
- `toLineupMatchInfo(state: MatchState): LineupMatchInfo` in `src/lib/lineup.ts` (uses
  `isSetBreak`); the pre-match `LineupMatchInfo` comes from the page load.

### 6.4 Overlay layer

`LineupOverlayController` (`overlay-controller.svelte.ts`):

```ts
export class LineupOverlayController {
	current = $state<LineupShowPayload | null>(null);
	constructor(initial: LineupShowPayload | null, now?: () => number);
	apply(event: SSEEvent): void; // handles 'lineupShow', ignores the rest
	set(payload: LineupShowPayload | null): void; // starts a setTimeout(remainingMs) that sets null
	dispose(): void;
}
```

The timing decision is a pure function in `src/lib/lineup.ts`:
`hideDelayMs(payload: LineupShowPayload | null): number | null` (null when hidden or
`remainingMs <= 0`). The controller itself is tested with `vi.useFakeTimers()`.

`LineupOverlayHost.svelte` props: `{ controller: LineupOverlayController; bugEl: HTMLElement |
null }`. It renders a sibling of the scaled `.overlay` div, never inside it and never inside the
custom code iframe: `position: fixed; inset: 0; pointer-events: none; z-index: 10000`. Inside, a
reference frame of 1920x1080 (landscape, when `innerWidth >= innerHeight`) or 1080x1920
(portrait), scaled with `transform: scale(min(innerWidth / frameW, innerHeight / frameH))` from
the top left. It measures `bugEl.getBoundingClientRect()` with a `ResizeObserver` and converts to
frame coordinates. If the measured width is above 60 % of the viewport (custom code iframe), it
uses the nominal Kinetic bug instead: x, y and scale from the URL, size 436x128 times scale. The
measured rect includes the Drawer pause drawer and Kinetic banners when they are open, so a panel
placed under `bug.y + bug.height` moves down with them. Variants must accept `bug` changing while
visible.

Wiring in both overlay pages, done once in the base:

```svelte
const lineupOverlay = new LineupOverlayController(data.lineupShow ?? null);
// in handleEvent: lineupOverlay.apply(parsed);
// cleanup: lineupOverlay.dispose();
<LineupOverlayHost controller={lineupOverlay} bugEl={overlayEl} />   <!-- outside {#if match} -->
```

`overlayEl` is `bind:this` on the existing `.overlay` div (null before the match starts; the host
then uses the nominal bug rect).

Every overlay variant must: stay inside the 5 % safe area (landscape) and keep top 240 and bottom
480 px free in portrait; not cover the middle of the court; use brand tokens from `src/app.css`
(`--ink`, `--paper`, `--grey-*`, `--cool` for liberos, `--pulse` only for small accents), radius
0, Inter for names, JetBrains Mono tabular for numbers (`k-mono`), team names uppercase; render
`hasPositions: false` as a list; render one or two teams; title "STARTING SIX" plus "SET n"
(German "Startaufstellung" only where the Figma variant shows both); stay readable at 50 % size
(numbers at least 28 px, names at least 22 px in frame units).

### 6.5 Default variants (base)

- Input `default` ("Standard", `hasPositions: true`): six number fields labelled I to VI in a
  2x3 grid in court order (IV III II above V VI I), two libero fields, each with the resolved name
  below or a name field when the number is not in the roster, a captain toggle on starters,
  "Speichern" disabled while `validateLineup` reports issues, issues listed in German.
- Carry `default` ("Manuell"): when `previous` exists and `lineup.status === 'empty'`, a button
  "Wie Satz {n-1}" (calls `onCarry(0)`); then the input.
- Overlay `default` ("Liste unter dem Bug"): one column per shown team directly under the bug,
  ink background, team name row, six rows "number  SHORTNAME" (captain marked with a small "C"),
  libero rows in `--cool` with "L". Same in portrait.

### 6.6 What a variant branch may and may not touch

May create or change only:

- `src/lib/components/lineup/<kind>/variants/<id>/**`: the component, `index.ts`, local helpers
  (`*.ts`) and their tests (`*.test.ts`).

Must not touch anything else, in particular: `src/lib/types.ts`, `src/lib/lineup*.ts`,
`src/lib/server/**`, `src/routes/**`, `drizzle/**`, the registry `index.ts` files, `registry.ts`,
`types.ts`, `LineupCard.svelte`, `LineupOverlayHost.svelte`, `src/app.css`, `package.json`,
`package-lock.json` (no new dependencies). If a shared helper is missing, write it inside the
variant folder and name it in the commit body under "Needs in base:". Commit on the variant
branch only. Push only when the owner asks. Never rebase; take base fixes with `git merge
feature/lineup-base`.

### 6.7 Dev gallery `/dev/lineup`

`src/routes/dev/lineup/+page.server.ts` throws `error(404)` unless `dev`. `+page.svelte` shows:

- Every overlay variant in a 1920x1080 frame (scaled to 50 %) and a 1080x1920 frame (scaled to
  25 %) on a dark court backdrop, with `SAMPLE_SHOW_PAYLOAD` for both teams, home only, and a
  `hasPositions: false` copy.
- Every input variant inside a 390 px wide phone frame, wired to `createMemoryLineupApi` seeded
  with `SAMPLE_ROSTERS`, so it works without database or server.
- Every carry variant in a phone frame, seeded with set 1 confirmed and `currentSet: 2`,
  `inSetBreak: true`.

`hooks.server.ts`: add `const DEV_GALLERY = /^\/dev\/lineup$/;` and treat it as public only when
`dev` is true (`import { dev } from '$app/environment'`). In production the path stays private and
the load answers 404.

## 7. Proofs of concept

The table is the starting point. Design agents may rename or add variants; Figma (pages 01 "Eingabe
A Liste", 02 "Eingabe B Positionen", 03 "Satz zu Satz", 04 "Overlay A Liste", 05 "Overlay B
Positionen", 06 "Runde 2 Empfehlung") is the visual source. A renamed variant keeps its folder
id. Component file paths are relative to `src/lib/components/lineup/`. Ports are for the dev
server of each worktree.

| Id | Branch | Worktree | Port | Component file | Must do | Acceptance |
|---|---|---|---|---|---|---|
| A1 | `poc/lineup-a1` | `/Users/miggi/miggisrc/scoring-wt/lineup-a1` | 5201 | `input/variants/a1/A1RosterTap.svelte` | `hasPositions: false`. Roster as a tap list sorted by number; tap adds as starter in tap order (max 6), a second control per row marks libero (max 2); captain from roster. With roster `none`: a number field plus optional name adds a manual row. | Sample home set 1 in at most 8 taps plus "Speichern"; duplicates impossible; works with empty roster; removing a starter by tapping again |
| A2 | `poc/lineup-a2` | `.../lineup-a2` | 5202 | `input/variants/a2/A2Keypad.svelte` | `hasPositions: false`. Six number boxes then two libero boxes, own on-screen keypad (0 to 9, delete, next, "L"), no system keyboard; names resolve live; unknown number shows "?" with optional name. | "9 3 7 5 8 11 L 12" with the keypad only; guest set 1 by numbers only; focus moves on automatically after two digits or "next" |
| A3 | `poc/lineup-a3` | `.../lineup-a3` | 5203 | `input/variants/a3/A3NumberTiles.svelte` | `hasPositions: false`. Grid of number tiles (roster numbers, or 1 to 30 when roster `none`), tap selects in order, libero mode toggle, "+" tile for another number. | Sample home and guest in under 10 taps each; tile shows the selection order; libero tiles in `--cool` |
| B1 | `poc/lineup-b1` | `.../lineup-b1` | 5204 | `input/variants/b1/B1CourtTap.svelte` | `hasPositions: true`. Court from own baseline (`courtCells('bottom')`), tap a cell, pick a player from a sheet (roster list plus number keypad fallback); libero cells beside the court. | Positions stored at the right index (I 9 at index 0); a picked player leaves the sheet; works with roster `none` |
| B2 | `poc/lineup-b2` | `.../lineup-b2` | 5205 | `input/variants/b2/B2TypedPositions.svelte` | `hasPositions: true`. Six inputs in coach card order I to VI plus liberos, live court preview updating per keystroke. | Typing "9 3 7 5 8 11" fills I to VI; preview shows IV III II over V VI I with the right numbers; duplicate highlighted in preview and fields |
| B3 | `poc/lineup-b3` | `.../lineup-b3` | 5206 | `input/variants/b3/B3PlayerThenCell.svelte` | `hasPositions: true`. Pick a player, then tap a cell; rotate buttons turn the six by one position each way (`rotateStarters`). | Rotate once on sample gives I 3, II 7, III 5, IV 8, V 11, VI 9; rotate back restores |
| C1 | `poc/lineup-c1` | `.../lineup-c1` | 5207 | `carry/variants/c1/C1AutoPrefill.svelte` | When the set's lineup is empty and `previous` exists, call `onCarry(0)` once automatically; show "Aus Satz {n-1} übernommen" with "Bestätigen" (save unchanged) and "Ändern" (opens Input). | Seed `--started`: opening set 2 shows carried lineup without a tap; one tap confirms; no auto carry in set 1 or when already carried or confirmed |
| C2 | `poc/lineup-c2` | `.../lineup-c2` | 5208 | `carry/variants/c2/C2SetBreakPrompt.svelte` | When `match.inSetBreak` and the lineup of `currentSet` is empty, a prominent prompt with three choices: "Wie Satz {n-1}", "Rotiert" (with step count, only when `previous.hasPositions`), "Neu eingeben". | Prompt visible with seed `--started`; hidden after a choice and outside set breaks; "Rotiert" 1 gives the B3 result |
| C3 | `poc/lineup-c3` | `.../lineup-c3` | 5209 | `carry/variants/c3/C3SwapOnly.svelte` | Shows `previous` as editable starting point; edits are only swap two slots (`swapStarters`) or replace one slot by number (substitution style); "Bestätigen" saves. Falls back to Input when no previous. | Swap I and VI on the sample in 2 taps; replace 11 by 14 in 3 taps; liberos keep |
| OA1 | `poc/lineup-oa1` | `.../lineup-oa1` | 5210 | `overlay/variants/oa1/OA1UnderBug.svelte` | Panel slides out from under the bug (`slideOut` axis y), one or two team columns, list style, libero in `--cool`. | Below `bug` also when the Drawer drawer is open; inside safe area 16:9 and 9:16; correct with `?noanim=1` |
| OA2 | `poc/lineup-oa2` | `.../lineup-oa2` | 5211 | `overlay/variants/oa2/OA2LowerThird.svelte` | Lower third strip at the bottom safe line, one strip per team stacked, numbers and short names in a row. | Two teams fit 1920 wide with "Schneider"; in 9:16 strip sits above the bottom 480 px |
| OA3 | `poc/lineup-oa3` | `.../lineup-oa3` | 5212 | `overlay/variants/oa3/OA3Mirrored.svelte` | Home panel at left edge, guest at right edge, mirrored (numbers toward the outside or inside as in Figma); centre of court free. | One team shows only its side; centre 40 % of the frame width stays free |
| OB1 | `poc/lineup-ob1` | `.../lineup-ob1` | 5213 | `overlay/variants/ob1/OB1CourtBoth.svelte` | Small court from above with both teams (`courtCells('left')` and `'right'`), liberos beside each half; list fallback for `hasPositions: false`. | Home V VI I back column, guest I VI V back column with sample numbers; fallback list for a list lineup |
| OB2 | `poc/lineup-ob2` | `.../lineup-ob2` | 5214 | `overlay/variants/ob2/OB2HalfCourtList.svelte` | One team: half court (`courtCells('bottom')`) next to a name list ordered I to VI; two teams shown one after the other or side by side as in Figma. | Numbers in court and list agree; long name not cut |
| OB3 | `poc/lineup-ob3` | `.../lineup-ob3` | 5215 | `overlay/variants/ob3/OB3BugGrid.svelte` | Compact 2x3 number grid attached to the bug's right edge per team, libero below; no names or short names only. | Attached to `bug.x + bug.width` and follows bug changes; fits 1080 portrait width |

Common acceptance for every branch: section 9 checks pass; the variant appears in `/dev/lineup`
and through its URL parameter; only files allowed by section 6.6 changed (`git diff --stat
feature/lineup-base` shows one folder); its own test file covers its local logic (for example
tap order, keypad state machine, which cells receive which index).

Create a variant worktree (from the main checkout, after the base is frozen):

```sh
cd /Users/miggi/miggisrc/scoring
git worktree add -b poc/lineup-a1 /Users/miggi/miggisrc/scoring-wt/lineup-a1 feature/lineup-base
cd /Users/miggi/miggisrc/scoring-wt/lineup-a1
cp /Users/miggi/miggisrc/scoring/.env .env && npm ci
```

## 8. Base branch `feature/lineup-base`

Worktree: `/Users/miggi/miggisrc/scoring-wt/lineup-base`, port 5200. Test first for every task
with logic: write the test, see it fail, implement, see it pass, commit. One commit per task,
Conventional Commits style as in `git log` (for example `feat(lineup): ...`).

### 8.1 Tasks

| # | Task | Files |
|---|---|---|
| B0 | Create the worktree (`git worktree add -b feature/lineup-base /Users/miggi/miggisrc/scoring-wt/lineup-base main`), copy `.env`, `npm ci`, copy `docs/lineup-concept/` from the main checkout and commit it | `docs/lineup-concept/*` |
| B1 | Types of section 1.2 and the two `SSEEvent` members; `LineupCarryBody`, `LineupShowBody` plain types | `src/lib/types.ts` |
| B2 | Sample data | `src/lib/lineup-sample.ts` |
| B3 | Pure helpers and tests (section 5.1), plus `toLineupMatchInfo`, `hideDelayMs` | `src/lib/lineup.ts`, `src/lib/lineup.test.ts` |
| B4 | Schema, migration, README; apply locally (8.3) | `src/lib/server/db/schema.ts`, `drizzle/0010_lineups.sql`, `drizzle/meta/*`, `drizzle/0010_README.md` |
| B5 | Zod schemas and tests (valid sample, length not 6, number 100, three liberos, duplicate sides, durationSec 4 and 121) | `src/lib/server/validation.ts`, `src/lib/server/validation.test.ts` |
| B6 | `getTeamRoster`; fixture selection | `src/lib/server/swiss-volley.ts`, `.env.example` |
| B7 | Service and tests (section 5.2) | `src/lib/server/lineup.ts`, `src/lib/server/lineup.test.ts` |
| B8 | Handler factories, tests, ten route files | `src/lib/server/lineup-routes.ts`, `src/lib/server/lineup-routes.test.ts`, `src/routes/api/matches/[matchId]/lineup/**`, `src/routes/api/c/[controlToken]/lineup/**` |
| B9 | SSE snapshot and overlay data, update tests | `src/routes/api/matches/[matchId]/stream/+server.ts` and `server.test.ts`, `src/lib/server/overlay-data.ts` and `overlay-data.test.ts`, `src/routes/overlay/[slug]/+page.server.ts` |
| B10 | Guest and signed in pre-match (section 3.4), tests, "Aufstellung" buttons | `src/routes/c/[controlToken]/+page.server.ts`, `+page.svelte`, `page.server.test.ts`, `src/routes/api/c/[controlToken]/server.test.ts`, `src/routes/matches/[matchId]/control/+page.server.ts`, `+page.svelte`, `page.server.test.ts`, `src/routes/(app)/teams/[teamId]/+page.svelte`, `src/routes/(app)/dashboard/+page.svelte` |
| B11 | Client api and tests | `src/lib/lineup-client.ts`, `src/lib/lineup-client.test.ts` |
| B12 | Variant types, registries, `pickVariant`, registry tests (unique ids, `default` present in each, `pickVariant` ignores the parameter when not dev, falls back on unknown id) | `src/lib/components/lineup/types.ts`, `registry.ts`, `registry.test.ts`, `input/index.ts`, `carry/index.ts`, `overlay/index.ts` |
| B13 | Default input, carry and overlay variants (6.5) | `src/lib/components/lineup/*/variants/default/*` |
| B14 | `LineupCard`, `LineupVariantSwitcher`, wiring in both control pages; markup tests in the style of `src/routes/c/[controlToken]/page.test.ts` (page contains `<LineupCard`, api base path is right) | `src/lib/components/lineup/LineupCard.svelte`, `LineupVariantSwitcher.svelte`, both control `+page.svelte`, `page.test.ts` files |
| B15 | Overlay controller, host, wiring in both overlay pages; controller test with `vi.useFakeTimers()` | `src/lib/components/lineup/overlay-controller.svelte.ts`, `LineupOverlayHost.svelte`, `src/routes/matches/[matchId]/overlay/+page.svelte`, `src/routes/overlay/[slug]/+page.svelte` |
| B16 | Dev gallery and hooks change; test in `src/lib/server/public-paths.test.ts` style for the dev only rule (extract `isDevGalleryPath(path, isDev)` into `src/lib/server/public-paths.ts`) | `src/routes/dev/lineup/+page.server.ts`, `+page.svelte`, `src/hooks.server.ts`, `src/lib/server/public-paths.ts` |
| B17 | Seed script (8.2) | `scripts/seed-lineup-demo.mjs` |
| B18 | Full checks (section 9), manual walk through 8.4, `verifier` review of the diff, then freeze | |

### 8.2 Seed script `scripts/seed-lineup-demo.mjs`

Plain Node ESM with the `postgres` package (no TypeScript, no `$lib`). Run with
`node --env-file=.env scripts/seed-lineup-demo.mjs [--org <orgId>] [--started] [--port 5200]`.

- Org: `--org`, else the `org_id` of the most recently created row in `teams` (so it lands in the
  org of the local signed in user), else `'default'`.
- Fixed guest token `00000000-0000-4000-8000-00000000c0de`. First deletes the match with that
  `control_token` (cascade removes scores, timeouts, lineups), so the script is idempotent.
- Inserts a team `Demo VBC Thun` (if missing for that org, `swiss_volley_team_id` null) and a
  match: home `VBC Thun`, guest `Volley Bern`, status `upcoming`, `scheduled_at` now plus 1 hour,
  that control token, no `swiss_volley_match_id` (so the roster comes from the fixture in dev).
- `--started`: status `live`, one `scores` row with `current_set` 2, `home_sets` 1, `set_scores`
  `[{"home":25,"guest":21}]`, points 0:0 (set break), and set 1 lineups of both teams `confirmed`
  as in section 0.
- Prints the URLs: guest control `http://localhost:<port>/c/<token>`, signed in control
  `/matches/<id>/control`, overlay `/matches/<id>/overlay`, gallery `/dev/lineup`.

### 8.3 Run locally

Code says: no dev auth bypass exists, and none is added. The guest link and the overlay are
public, so every proof of concept can be shown without signing in. Signing in works with the local
Keycloak from `docker-compose.yml` after creating a user once (`docs/keycloak-setup.md`, about two
minutes).

```sh
# Database (and Keycloak for signed in use). Always from the main checkout: docker compose
# names the project after the folder, and a worktree folder would start a second Postgres.
cd /Users/miggi/miggisrc/scoring && docker compose up -d postgres keycloak

# Once per machine, after the base has the migration (both idempotent). All worktrees share
# this database and the demo match; run the seed again only to reset the demo.
cd /Users/miggi/miggisrc/scoring-wt/lineup-base
docker compose -p scoring exec -T postgres psql -U scoring -d scoring < drizzle/0010_lineups.sql
node --env-file=/Users/miggi/miggisrc/scoring/.env scripts/seed-lineup-demo.mjs --started

# Per worktree
cp /Users/miggi/miggisrc/scoring/.env .env
printf '\nLINEUP_ROSTER_FIXTURE=1\n' >> .env
npm ci
npm run dev -- --port 5200 --strictPort
```

SSE runs in memory per process. Open the control page and the overlay on the same port; a lineup
shown from port 5201 never reaches an overlay on port 5202.

### 8.4 What the owner sees in the base

1. `http://localhost:5200/c/00000000-0000-4000-8000-00000000c0de`: guest page in the set break of
   set 2 with the Startaufstellung card. Set 1 shows both lineups confirmed. Set 2 "Wie Satz 1".
2. `http://localhost:5200/matches/<id>/overlay` in a second window sized 1920x1080: "Im Stream
   zeigen, Beide" shows the default panel under the bug for 20 s, then it hides by itself.
   Reloading the overlay mid show brings the panel back with the remaining time.
3. Seed without `--started`: guest page shows the pre-match screen with the card; score buttons
   are absent and `PUT /api/c/<token>` still answers 409.
4. `http://localhost:5200/dev/lineup`: every registered variant side by side.

## 9. Tests and checks

Every branch, before each commit that ends a task and before handing over:

```sh
npm run check        # svelte-kit sync + svelte-check, must be 0 errors
npx vitest run       # all tests green
```

Browser check: start as in 8.3 on the branch's port, open `/dev/lineup`, the guest link with the
variant parameter (`?lineupInput=a2`, `?lineupCarry=c1`), and the overlay with
`?lineupOverlay=oa1` and again with `&noanim=1`. Check phone width 390 px in the browser's device
toolbar. For overlays also a 1080x1920 window.

Test style: vitest, `describe` and `it('does x when y')`, module mocks with `vi.hoisted` and
`vi.mock('$lib/server/db/index.js', ...)` as in `src/routes/api/c/[controlToken]/server.test.ts`.
Svelte components are not mounted in tests (the repo has no component test setup); keep logic in
`.ts` files next to the component and test those; page wiring is checked with markup tests that
read the `.svelte` source like `src/routes/c/[controlToken]/page.test.ts`.

Final step of the base and of each review cycle: run the `verifier` agent on the diff (SSE,
timers and the guest access change are the risky parts).

## Known limits

Accepted for the proofs of concept, not solved in the base:

- The streaming app lays out its overlay WebView as a box the size of the score bug. A lineup panel outside that box is clipped in the app until the overlay box is enlarged there.
- All variants ship eagerly (`import.meta.glob` with `eager: true`). There is no lazy loading for production.
- Guests can show, hide, reset and carry lineups and fetch rosters. There is no extra rate limit for guest routes.
- Every control page with a LineupCard opens one more stream connection (`/api/matches/{id}/stream`).
- Variants are only rendered in the browser. A variant that throws disappears (one `console.error`) and scoring keeps running, but it is not caught during server rendering.

## 10. Risiken und offene Fragen

Risiken:

- Gegnerkader: Ob der API-Schlüssel fremde Teams lesen darf, ist ungeprüft. Ohne Kader bleibt
  nur die Eingabe von Hand.
- Zwei Schreibende auf derselben Aufstellung: Der letzte Speichervorgang gewinnt. Die andere
  Person sieht die Änderung erst nach dem SSE-Refresh.
- Die Gastfreigabe vor Spielbeginn öffnet die Gastseite früher. Punkte und Timeouts bleiben
  gesperrt, Spielernamen sind aber über den Link sichtbar.
- Spielernamen (oft Minderjährige) erscheinen im Stream, sobald die Aufstellung gezeigt wird.
- Das Overlay misst den Bug. Bei Custom-Code-Overlays wird eine Nenngrösse geschätzt, und das
  Panel kann danebenliegen.

Fragen an den Owner:

1. Richtung A (Liste) oder B (Positionen I bis VI), oder beide mit Umschalter pro Spiel?
2. Soll die Aufstellung im Overlay vor dem ersten Ballwechsel automatisch erscheinen oder nur
   per Knopf?
3. Anzeigedauer: Sind 20 s als Standard richtig, und sollen beide Teams gleichzeitig oder
   nacheinander erscheinen?
4. Soll die Webseite den Gastlink schon vor Spielbeginn erstellen können (heute nur die App)?
5. Titel im Stream: Englisch "STARTING SIX", Deutsch "Startaufstellung" oder beides?
6. Captain und Libero im Overlay markieren oder nur in der Eingabe?
7. Sollen Gäste die Aufstellung beider Teams bearbeiten dürfen oder nur die eigene?
