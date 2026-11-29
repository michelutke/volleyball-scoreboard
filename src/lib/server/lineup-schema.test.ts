import { describe, it, expect, vi, beforeEach } from 'vitest';

const execute = vi.fn();
vi.mock('$lib/server/db/index.js', () => ({ db: { execute } }));

const { ensureLineupSchema } = await import('./lineup-schema.js');

function statementText(call: unknown[]): string {
	return JSON.stringify(call[0]);
}

describe('ensureLineupSchema', () => {
	beforeEach(() => {
		execute.mockReset();
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});

	it('adds the matches column first, then the table, the foreign key and the index', async () => {
		execute.mockResolvedValue([]);
		await ensureLineupSchema();
		expect(execute).toHaveBeenCalledTimes(4);
		expect(statementText(execute.mock.calls[0])).toContain('ADD COLUMN IF NOT EXISTS \\"lineup_show\\"');
		expect(statementText(execute.mock.calls[1])).toContain('CREATE TABLE IF NOT EXISTS \\"lineups\\"');
		expect(statementText(execute.mock.calls[3])).toContain('CREATE UNIQUE INDEX IF NOT EXISTS');
	});

	it('keeps going and does not throw when a statement fails', async () => {
		execute.mockRejectedValueOnce(new Error('permission denied')).mockResolvedValue([]);
		await expect(ensureLineupSchema()).resolves.toBeUndefined();
		expect(execute).toHaveBeenCalledTimes(4);
		expect(console.error).toHaveBeenCalledTimes(1);
	});
});
