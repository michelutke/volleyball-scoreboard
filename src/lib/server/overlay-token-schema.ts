import { sql } from 'drizzle-orm';
import { db } from '$lib/server/db/index.js';

/** Same statements as drizzle/0011_overlay_token.sql, all safe to repeat. */
const STATEMENTS = [
	`ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "overlay_token" text DEFAULT gen_random_uuid()::text NOT NULL`,
	`CREATE UNIQUE INDEX IF NOT EXISTS "matches_overlay_token_idx" ON "matches" USING btree ("overlay_token")`
];

/**
 * Makes sure `matches.overlay_token` exists before the first request is served. Every query on
 * `matches` selects it, so a deployment that starts before migration 0011 would otherwise stop
 * scoring. Each statement runs on its own so that one failure does not skip the rest.
 */
export async function ensureOverlayTokenSchema(): Promise<void> {
	for (const statement of STATEMENTS) {
		try {
			await db.execute(sql.raw(statement));
		} catch (error) {
			console.error(`[overlay-token] schema statement failed: ${statement.slice(0, 60)}`, error);
		}
	}
}
