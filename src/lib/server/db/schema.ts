import { pgTable, primaryKey, serial, text, integer, boolean, timestamp, jsonb, customType, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { LineupSlot, LineupShowStored } from '../../types.js';

const bytea = customType<{ data: Uint8Array<ArrayBuffer>; driverData: Buffer }>({
	dataType: () => 'bytea',
	toDriver: (value) => Buffer.from(value),
	fromDriver: (value) => new Uint8Array(value)
});

export const settings = pgTable('settings', {
	orgId: text('org_id').notNull().default('default'),
	key: text('key').notNull(),
	value: text('value').notNull()
}, (t) => [primaryKey({ columns: [t.orgId, t.key] })]);

export const teams = pgTable('teams', {
	id: serial('id').primaryKey(),
	orgId: text('org_id').notNull().default('default'),
	name: text('name').notNull(),
	swissVolleyTeamId: text('swiss_volley_team_id'),
	createdAt: timestamp('created_at').notNull().defaultNow()
});

export const matches = pgTable('matches', {
	id: serial('id').primaryKey(),
	orgId: text('org_id').notNull().default('default'),
	teamId: integer('team_id').references(() => teams.id, { onDelete: 'set null' }),
	homeTeamName: text('home_team_name').notNull().default('Heim'),
	guestTeamName: text('guest_team_name').notNull().default('Gast'),
	homeJerseyColor: text('home_jersey_color').notNull().default('#1e40af'),
	guestJerseyColor: text('guest_jersey_color').notNull().default('#dc2626'),
	showJerseyColors: boolean('show_jersey_colors').notNull().default(true),
	showSetScores: boolean('show_set_scores').notNull().default(false),
	overlayBg: text('overlay_bg').notNull().default('#1a1a1a'),
	overlayBg2: text('overlay_bg2').notNull().default('#1a1a1a'),
	overlayBgGradient: boolean('overlay_bg_gradient').notNull().default(false),
	overlayText: text('overlay_text').notNull().default('#ffffff'),
	overlayRounded: boolean('overlay_rounded').notNull().default(false),
	overlayDivider: text('overlay_divider').notNull().default('#2a2a2a'),
	overlaySatsBg: text('overlay_sats_bg').notNull().default('#1a1a1a'),
	overlaySetScoreBg: text('overlay_set_score_bg').notNull().default('#1a1a1a'),
	homeTeamLogo: text('home_team_logo'),
	guestTeamLogo: text('guest_team_logo'),
	scoreColor: text('score_color').notNull().default('#1a1a1a'),
	scoreColor2: text('score_color2').notNull().default('#1a1a1a'),
	scoreColorGradient: boolean('score_color_gradient').notNull().default(false),
	designTemplateId: integer('design_template_id').references(() => designTemplates.id, { onDelete: 'set null' }),
	status: text('status', { enum: ['upcoming', 'live', 'finished'] }).notNull().default('upcoming'),
	swissVolleyMatchId: text('swiss_volley_match_id'),
	scheduledAt: timestamp('scheduled_at'),
	venue: text('venue'),
	league: text('league'),
	controlToken: text('control_token'),
	/** Unguessable part of the public overlay URL; without it a private custom design is not served. */
	overlayToken: text('overlay_token').notNull().default(sql`gen_random_uuid()::text`),
	finishedAt: timestamp('finished_at'),
	scoreboardLayout: text('scoreboard_layout'),
	scoreboardOptions: jsonb('scoreboard_options'),
	lineupShow: jsonb('lineup_show').$type<LineupShowStored>(),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
}, (t) => [uniqueIndex('matches_overlay_token_idx').on(t.overlayToken)]);

export const designTemplates = pgTable('design_templates', {
	id: serial('id').primaryKey(),
	orgId: text('org_id').notNull().default('default'),
	name: text('name').notNull(),
	isDefault: boolean('is_default').notNull().default(false),
	overlayBg: text('overlay_bg').notNull().default('#1a1a1a'),
	overlayBg2: text('overlay_bg2').notNull().default('#1a1a1a'),
	overlayBgGradient: boolean('overlay_bg_gradient').notNull().default(false),
	overlayText: text('overlay_text').notNull().default('#ffffff'),
	overlayRounded: boolean('overlay_rounded').notNull().default(false),
	overlayDivider: text('overlay_divider').notNull().default('#2a2a2a'),
	overlaySatsBg: text('overlay_sats_bg').notNull().default('#1a1a1a'),
	overlaySetScoreBg: text('overlay_set_score_bg').notNull().default('#1a1a1a'),
	scoreColor: text('score_color').notNull().default('#1a1a1a'),
	scoreColor2: text('score_color2').notNull().default('#1a1a1a'),
	scoreColorGradient: boolean('score_color_gradient').notNull().default(false),
	customCode: text('custom_code'),
	isPublic: boolean('is_public').notNull().default(false),
	description: text('description'),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const scores = pgTable('scores', {
	id: serial('id').primaryKey(),
	matchId: integer('match_id')
		.notNull()
		.references(() => matches.id, { onDelete: 'cascade' }),
	homePoints: integer('home_points').notNull().default(0),
	guestPoints: integer('guest_points').notNull().default(0),
	homeSets: integer('home_sets').notNull().default(0),
	guestSets: integer('guest_sets').notNull().default(0),
	currentSet: integer('current_set').notNull().default(1),
	setScores: jsonb('set_scores').notNull().default('[]'),
	serviceTeam: text('service_team', { enum: ['home', 'guest'] }).notNull().default('home'),
	createdAt: timestamp('created_at').notNull().defaultNow()
});

export const timeouts = pgTable('timeouts', {
	id: serial('id').primaryKey(),
	matchId: integer('match_id')
		.notNull()
		.references(() => matches.id, { onDelete: 'cascade' }),
	team: text('team', { enum: ['home', 'guest'] }).notNull(),
	set: integer('set').notNull(),
	createdAt: timestamp('created_at').notNull().defaultNow()
});

export const orgImages = pgTable('org_images', {
	orgId: text('org_id').notNull(),
	kind: text('kind', { enum: ['thumbnail_photo', 'club_logo'] }).notNull(),
	contentType: text('content_type').notNull(),
	data: bytea('data').notNull(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, (t) => [primaryKey({ columns: [t.orgId, t.kind] })]);

export const lineups = pgTable('lineups', {
	id: serial('id').primaryKey(),
	matchId: integer('match_id')
		.notNull()
		.references(() => matches.id, { onDelete: 'cascade' }),
	setNumber: integer('set_number').notNull(),
	team: text('team', { enum: ['home', 'guest'] }).notNull(),
	hasPositions: boolean('has_positions').notNull().default(false),
	starters: jsonb('starters').$type<LineupSlot[]>().notNull().default([]),
	liberos: jsonb('liberos').$type<LineupSlot[]>().notNull().default([]),
	status: text('status', { enum: ['carried', 'confirmed'] }).notNull(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, (t) => [uniqueIndex('lineups_match_set_team_idx').on(t.matchId, t.setNumber, t.team)]);
