import { Pool } from "pg";

/** Neon (serverless Postgres). Set DATABASE_URL (the Vercel Neon integration also sets POSTGRES_URL). Use the POOLED connection string. */
export const neonUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
export const useNeon = () => !!neonUrl();

let pool: Pool | null = null;
const getPool = () => (pool ??= new Pool({ connectionString: neonUrl(), max: 3, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 10_000 }));

let ready: Promise<void> | null = null;
function migrate(): Promise<void> {
  return (ready ??= (async () => {
    const p = getPool();
    await p.query(`CREATE TABLE IF NOT EXISTS dealflow_state (
      id          integer PRIMARY KEY,
      data        jsonb,
      version     bigint NOT NULL DEFAULT 0,
      updated_at  timestamptz NOT NULL DEFAULT now()
    )`);
    // Append-only audit trail: one row per state change, so history survives even if the live document is reset.
    await p.query(`CREATE TABLE IF NOT EXISTS dealflow_audit (
      id          bigserial PRIMARY KEY,
      at          timestamptz NOT NULL DEFAULT now(),
      version     bigint NOT NULL,
      campaigns   integer NOT NULL,
      invitations integer NOT NULL,
      emails      integer NOT NULL
    )`);
  })().catch((e) => { ready = null; throw e; }));
}

/**
 * Runs `fn` inside a transaction holding a row lock on the single state row (SELECT ... FOR UPDATE).
 * Two serverless instances can therefore never interleave load -> mutate -> save, which the Blob store could not guarantee.
 * `seed()` supplies the initial document the first time (e.g. migrates whatever the previous Blob/file store held).
 */
export async function neonTransaction<S, T>(
  seed: () => Promise<S>,
  fn: (state: S) => Promise<{ result: T; next: S | null }>,
  counts: (s: S) => { campaigns: number; invitations: number; emails: number },
): Promise<T> {
  await migrate();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO dealflow_state (id, data) VALUES (1, NULL) ON CONFLICT (id) DO NOTHING");
    const row = await client.query("SELECT data FROM dealflow_state WHERE id = 1 FOR UPDATE");
    const current: S = row.rows[0]?.data ?? (await seed());
    const { result, next } = await fn(current);
    if (next !== null) {
      const u = await client.query("UPDATE dealflow_state SET data = $1::jsonb, version = version + 1, updated_at = now() WHERE id = 1 RETURNING version", [JSON.stringify(next)]);
      const c = counts(next);
      await client.query("INSERT INTO dealflow_audit (version, campaigns, invitations, emails) VALUES ($1, $2, $3, $4)", [u.rows[0].version, c.campaigns, c.invitations, c.emails]);
    }
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

export async function neonPing(): Promise<{ ok: boolean; version?: string; error?: string }> {
  try {
    await migrate();
    const r = await getPool().query("SELECT version FROM dealflow_state WHERE id = 1");
    return { ok: true, version: r.rows[0] ? String(r.rows[0].version) : "0" };
  } catch (e) {
    return { ok: false, error: (e as Error).message.slice(0, 120) };
  }
}
