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
--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "lineup_show" jsonb;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "lineups" ADD CONSTRAINT "lineups_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lineups_match_set_team_idx" ON "lineups" USING btree ("match_id","set_number","team");
