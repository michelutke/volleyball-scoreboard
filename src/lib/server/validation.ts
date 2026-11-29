import { z } from 'zod';
import { SCOREBOARD_LAYOUTS } from '$lib/components/scoreboards/index.js';

const teamEnum = z.enum(['home', 'guest']);
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{3,8}$/;
const hexColor = z.string().regex(HEX_COLOR_PATTERN);

const COLOR_OPTION_KEYS = new Set(
	SCOREBOARD_LAYOUTS.flatMap((layout) =>
		layout.customizableOptions.filter((option) => option.type === 'color').map((option) => option.key)
	)
);

export const scoreboardOptionsSchema = z
	.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
	.superRefine((options, ctx) => {
		for (const key of COLOR_OPTION_KEYS) {
			const value = options[key];
			if (value !== undefined && !(typeof value === 'string' && HEX_COLOR_PATTERN.test(value))) {
				ctx.addIssue({ code: 'custom', path: [key], message: 'Invalid colour' });
			}
		}
	});

export const matchCreateSchema = z.object({
	homeTeamName: z.string().max(100).optional(),
	guestTeamName: z.string().max(100).optional(),
	homeJerseyColor: hexColor.optional(),
	guestJerseyColor: hexColor.optional(),
	showJerseyColors: z.boolean().optional(),
	teamId: z.number().int().optional()
});

export const matchActionSchema = z.object({
	matchId: z.number().int(),
	action: z.enum(['addPoint', 'removePoint', 'reset', 'switchService', 'addSet', 'removeSet', 'undo']),
	team: teamEnum.optional()
});

export const matchSettingsSchema = z.object({
	matchId: z.number().int(),
	homeTeamName: z.string().max(100).optional(),
	guestTeamName: z.string().max(100).optional(),
	homeJerseyColor: hexColor.optional(),
	guestJerseyColor: hexColor.optional(),
	showJerseyColors: z.boolean().optional(),
	showSetScores: z.boolean().optional(),
	homeTeamLogo: z.string().url().nullish(),
	guestTeamLogo: z.string().url().nullish(),
	designTemplateId: z.number().int().nullish()
});

export const timeoutSchema = z.object({
	matchId: z.number().int(),
	team: teamEnum
});

export const controlActionSchema = z.object({
	action: z.enum(['addPoint', 'removePoint', 'reset', 'switchService', 'addSet', 'removeSet', 'undo']),
	team: teamEnum.optional()
});

export const controlTimeoutSchema = z.object({
	team: teamEnum
});

export const matchIdActionSchema = z.object({
	action: z.enum(['addPoint', 'removePoint', 'reset', 'switchService', 'addSet', 'removeSet', 'undo', 'generateControlToken']),
	team: teamEnum.optional()
});

export const matchIdSettingsSchema = z.object({
	homeTeamName: z.string().max(100).optional(),
	guestTeamName: z.string().max(100).optional(),
	homeJerseyColor: hexColor.optional(),
	guestJerseyColor: hexColor.optional(),
	showJerseyColors: z.boolean().optional(),
	showSetScores: z.boolean().optional(),
	homeTeamLogo: z.string().url().nullish(),
	guestTeamLogo: z.string().url().nullish(),
	designTemplateId: z.number().int().nullish(),
	scoreboardLayout: z.string().min(1).max(64).nullish(),
	scoreboardOptions: scoreboardOptionsSchema.nullish()
});

export const teamCreateSchema = z.object({
	name: z.string().min(1).max(100),
	swissVolleyTeamId: z.string().max(50).nullish()
});

export const designTemplateCreateSchema = z.object({
	name: z.string().min(1).max(100),
	isDefault: z.boolean().optional(),
	overlayBg: hexColor.optional(),
	overlayBg2: hexColor.optional(),
	overlayBgGradient: z.boolean().optional(),
	overlayText: hexColor.optional(),
	overlayRounded: z.boolean().optional(),
	overlayDivider: hexColor.optional(),
	overlaySatsBg: hexColor.optional(),
	overlaySetScoreBg: hexColor.optional(),
	scoreColor: hexColor.optional(),
	scoreColor2: hexColor.optional(),
	scoreColorGradient: z.boolean().optional(),
	customCode: z.string().max(50000).nullish(),
	isPublic: z.boolean().optional(),
	description: z.string().max(500).nullish()
});

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
	return UUID_PATTERN.test(value);
}

export const userInviteSchema = z.object({
	email: z.string().email().max(255)
});

export const userPatchSchema = z.object({
	isAdmin: z.boolean()
});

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

export type LineupCarryParsed = z.output<typeof lineupCarrySchema>;
export type LineupShowParsed = z.output<typeof lineupShowSchema>;
