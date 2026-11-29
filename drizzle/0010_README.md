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

Deploy order matters. If the code ships before the SQL, every query on `matches` fails (the new column is part of every select), and that includes scoring and the overlays.

The Docker image starts with `node migrate.mjs && node build` (see `Dockerfile`). `migrate.mjs` applies every journal entry newer than the latest one recorded in the database, so on a normal redeploy `0010` runs before the app starts, and the start is aborted if it fails. This only works while the database journal matches `drizzle/meta/_journal.json`. A database whose earlier migrations were applied by hand, or one created with `drizzle-kit push`, can make `migrate.mjs` replay old migrations and fail, so run the SQL by hand first to be safe:

```sh
psql "$DATABASE_URL" -f drizzle/0010_lineups.sql
```

The SQL uses `IF NOT EXISTS` and a guarded foreign key, so it is idempotent and safe to re-run, also after `migrate.mjs` ran it. Local `npm run dev` never migrates.

## Status

Not applied on prod. Proof of concept only.
