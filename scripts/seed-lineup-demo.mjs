// Demo match for the starting lineup feature (docs/lineup-concept/DEV-SPEC.md, section 8.2).
// Usage: node --env-file=.env scripts/seed-lineup-demo.mjs [--org <orgId>] [--started] [--port 5200]
import postgres from 'postgres';

const GUEST_TOKEN = '00000000-0000-4000-8000-00000000c0de';
const TEAM_NAME = 'Demo VBC Thun';
const ONE_HOUR_MS = 60 * 60 * 1000;
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

const HOME_SET_1 = {
	starters: [
		{ number: 9, name: 'Alina Wüthrich' },
		{ number: 3, name: 'Nina Aeschlimann', captain: true },
		{ number: 7, name: 'Jana von Allmen' },
		{ number: 5, name: 'Sara Zürcher' },
		{ number: 8, name: 'Mia Kaufmann' },
		{ number: 11, name: 'Elin Schneider-Oberholzer' }
	],
	liberos: [{ number: 12, name: 'Noemi Gerber' }]
};

const GUEST_SET_1 = {
	starters: [
		{ number: 4, name: 'Meier' },
		{ number: 10, name: 'Keller' },
		{ number: 2, name: 'Baumann' },
		{ number: 13, name: 'Frei' },
		{ number: 6, name: 'Graf' },
		{ number: 21, name: 'Roth' }
	],
	liberos: [{ number: 18, name: 'Suter' }]
};

function assertLocalDatabase(databaseUrl) {
	const host = new URL(databaseUrl).hostname;
	if (!LOCAL_HOSTS.includes(host)) {
		throw new Error(`Refusing to seed: the demo match has a publicly known guest token, but DATABASE_URL points to "${host}". Use a database on localhost or 127.0.0.1.`);
	}
}

function readOption(args, name) {
	const index = args.indexOf(name);
	return index >= 0 ? args[index + 1] : undefined;
}

async function resolveOrg(sql, requested) {
	if (requested) return requested;
	const [latest] = await sql`select org_id from teams order by created_at desc limit 1`;
	return latest?.org_id ?? 'default';
}

async function ensureTeam(sql, orgId) {
	const [existing] = await sql`select id from teams where org_id = ${orgId} and name = ${TEAM_NAME} limit 1`;
	if (existing) return existing.id;
	const [created] = await sql`insert into teams (org_id, name) values (${orgId}, ${TEAM_NAME}) returning id`;
	return created.id;
}

async function insertMatch(sql, orgId, teamId, started) {
	const scheduledAt = new Date(Date.now() + ONE_HOUR_MS);
	const status = started ? 'live' : 'upcoming';
	const [match] = await sql`
		insert into matches (org_id, team_id, home_team_name, guest_team_name, status, scheduled_at, control_token)
		values (${orgId}, ${teamId}, 'VBC Thun', 'Volley Bern', ${status}, ${scheduledAt}, ${GUEST_TOKEN})
		returning id`;
	return match.id;
}

async function insertStartedState(sql, matchId) {
	await sql`
		insert into scores (match_id, home_points, guest_points, home_sets, guest_sets, current_set, set_scores, service_team)
		values (${matchId}, 0, 0, 1, 0, 2, ${sql.json([{ home: 25, guest: 21 }])}, 'home')`;
	for (const [team, lineup] of [['home', HOME_SET_1], ['guest', GUEST_SET_1]]) {
		await sql`
			insert into lineups (match_id, set_number, team, has_positions, starters, liberos, status)
			values (${matchId}, 1, ${team}, true, ${sql.json(lineup.starters)}, ${sql.json(lineup.liberos)}, 'confirmed')`;
	}
}

async function main() {
	if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required, run with --env-file=.env');
	assertLocalDatabase(process.env.DATABASE_URL);
	const args = process.argv.slice(2);
	const started = args.includes('--started');
	const base = `http://localhost:${readOption(args, '--port') ?? '5200'}`;
	const sql = postgres(process.env.DATABASE_URL, { onnotice: () => {} });

	try {
		const orgId = await resolveOrg(sql, readOption(args, '--org'));
		await sql`delete from matches where control_token = ${GUEST_TOKEN}`;
		const teamId = await ensureTeam(sql, orgId);
		const matchId = await insertMatch(sql, orgId, teamId, started);
		if (started) await insertStartedState(sql, matchId);

		console.log(`Demo match ${matchId} in org ${orgId} (${started ? 'started, set break of set 2' : 'not started'})`);
		console.log(`Guest control: ${base}/c/${GUEST_TOKEN}`);
		console.log(`Signed in control: ${base}/matches/${matchId}/control`);
		console.log(`Overlay: ${base}/matches/${matchId}/overlay`);
		console.log(`Gallery: ${base}/dev/lineup`);
	} finally {
		await sql.end();
	}
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
