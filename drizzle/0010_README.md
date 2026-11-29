# 0010 Lineups: Manual Migration on Coolify

Starting lineup (Startaufstellung) per match, set and team, plus the overlay visibility of a shown lineup (see `docs/lineup-concept/DEV-SPEC.md`).

## What this adds

```sql
CREATE TABLE IF NOT EXISTS "lineups" (
	"id" serial PRIMARY KEY NOT NULL,
	"match_id" integer NOT NULL,
	"set_number" integer NOT NULL,
	"team" text NOT NULL,
	"has_positions" boolean DEFAULT false NOT NULL,
	"starters" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"liberos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "lineup_show" jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS "lineups_match_set_team_idx" ON "lineups" USING btree ("match_id","set_number","team");
```

One row per match, set and team, deleted together with the match. A missing row means "empty". `matches.lineup_show` holds the lineup currently shown in the stream (set, sides, end time) or null.

## Run on Coolify

Nothing to do by hand. Two things apply this schema, each on its own enough:

1. The Docker image starts with `node migrate.mjs && node build` (see `Dockerfile`), which applies `0010` when the database journal is in step with `drizzle/meta/_journal.json`.
2. The app runs the same statements at startup (`ensureLineupSchema` in `src/lib/server/lineup-schema.ts`, called from `init` in `src/hooks.server.ts`) before it serves the first request. They use `IF NOT EXISTS`, so repeating them is harmless.

The second one exists because every query on `matches` selects the new column: without it, scoring and the overlays would fail. To apply it by hand anyway:

```sh
psql "$DATABASE_URL" -f drizzle/0010_lineups.sql
```
