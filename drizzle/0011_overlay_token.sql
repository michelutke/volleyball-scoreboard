ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "overlay_token" text DEFAULT gen_random_uuid()::text NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "matches_overlay_token_idx" ON "matches" USING btree ("overlay_token");
