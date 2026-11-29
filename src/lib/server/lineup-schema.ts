import { sql } from 'drizzle-orm';
import { db } from '$lib/server/db/index.js';

/**
 * Same statements as drizzle/0010_lineups.sql, all safe to repeat. The order matters: the column
 * on `matches` comes first, because every query on `matches` (scoring included) selects it.
 */
const STATEMENTS = [
	`ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "lineup_show" jsonb`,
	`CREATE TABLE IF NOT EXISTS "lineups" (
		"id" serial PRIMARY KEY NOT NULL,
		"match_id" integer NOT NULL,
		"set_number" integer NOT NULL,
		"team" text NOT NULL,
		"has_positions" boolean DEFAULT false NOT NULL,
		"starters" jsonb DEFAULT '[]'::jsonb NOT NULL,
		"liberos" jsonb DEFAULT '[]'::jsonb NOT NULL,
		"status" text NOT NULL,
		"updated_at" timestamp with time zone DEFAULT now() NOT NULL
	)`,
	`DO $$ BEGIN
		ALTER TABLE "lineups" ADD CONSTRAINT "lineups_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;
	EXCEPTION
		WHEN duplicate_object THEN null;
	END $$`,
	`CREATE UNIQUE INDEX IF NOT EXISTS "lineups_match_set_team_idx" ON "lineups" USING btree ("match_id","set_number","team")`
];

/**
 * Makes sure the lineup schema exists before the first request is served. The deployment does not
 * reliably run migration 0010 before the new code starts, and without `matches.lineup_show` every
 * query on `matches` fails, which would stop scoring. Each statement runs on its own so that one
 * failure does not skip the rest.
 */
export async function ensureLineupSchema(): Promise<void> {
	for (const statement of STATEMENTS) {
		try {
			await db.execute(sql.raw(statement));
		} catch (error) {
			console.error(`[lineup] schema statement failed: ${statement.slice(0, 60)}`, error);
		}
	}
}
