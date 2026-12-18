# 0011 Overlay token: Manual Migration on Coolify

Adds an unguessable token per match. The public overlay URL carries it (`/matches/{id}/overlay?t={token}`), and only with it does the overlay show a private custom design. Without it the overlay still shows the score with the built-in scoreboard.

## What this adds

```sql
ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "overlay_token" text DEFAULT gen_random_uuid()::text NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "matches_overlay_token_idx" ON "matches" USING btree ("overlay_token");
```

The default is evaluated per row, so existing matches get distinct tokens when the column is added.

## Run on Coolify

Nothing to do by hand. Two things apply this schema, each on its own enough:

1. The Docker image starts with `node migrate.mjs && node build` (see `Dockerfile`), which applies `0011` when the database journal is in step with `drizzle/meta/_journal.json`.
2. The app runs the same statements at startup (`ensureOverlayTokenSchema` in `src/lib/server/overlay-token-schema.ts`, called from `init` in `src/hooks.server.ts`) before it serves the first request. They use `IF NOT EXISTS`, so repeating them is harmless.

## After deploy

Clubs with a private custom design must copy their OBS overlay URL again (dashboard, team page or match control). Old URLs without `?t=` fall back to the built-in scoreboard. The club permalink `/overlay/{slug}` keeps working unchanged.
