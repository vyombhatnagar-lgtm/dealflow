import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Db, DEFAULT_SETTINGS, newDb } from "@/core/db";
import { Deps } from "@/core/engine";
import { defaultInterpreter } from "@/core/interpret";
import { mailerFor } from "@/core/mailer";

/**
 * Persistence: whole-state JSON document.
 *  - SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY set -> table `dealflow_state` (see supabase/schema.sql), shared across serverless instances.
 *  - otherwise a local file (.data/db.json, or /tmp on Vercel: EPHEMERAL, not shared between instances).
 */
const FILE = process.env.DEALFLOW_DATA_PATH || (process.env.VERCEL ? path.join(os.tmpdir(), "dealflow-db.json") : path.join(process.cwd(), ".data", "db.json"));
const SB_URL = process.env.SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
export const persistenceKind = () => (SB_URL && SB_KEY ? "supabase" : "file");

async function load(): Promise<Db> {
  try {
    if (SB_URL && SB_KEY) {
      const r = await fetch(`${SB_URL}/rest/v1/dealflow_state?id=eq.1&select=data`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }, cache: "no-store" });
      if (!r.ok) throw new Error(`Supabase load failed: HTTP ${r.status}`);
      const rows = (await r.json()) as { data: Db }[];
      return rows[0]?.data ? { ...newDb(), ...rows[0].data } : newDb();
    }
    return { ...newDb(), ...JSON.parse(await fs.readFile(FILE, "utf8")) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return newDb();
    throw e;
  }
}

async function save(db: Db) {
  if (SB_URL && SB_KEY) {
    const r = await fetch(`${SB_URL}/rest/v1/dealflow_state?on_conflict=id`, {
      method: "POST",
      headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ id: 1, data: db, updated_at: new Date().toISOString() }),
    });
    if (!r.ok) throw new Error(`Supabase save failed: HTTP ${r.status}`);
    return;
  }
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(db));
}

let queue: Promise<unknown> = Promise.resolve();

/** Serialises all mutations in this process (load -> mutate -> save). */
export function withDb<T>(fn: (db: Db, deps: Deps) => Promise<T> | T, opts: { write?: boolean } = { write: true }): Promise<T> {
  const run = queue.then(async () => {
    const db = await load();
    db.settings = { ...DEFAULT_SETTINGS, ...db.settings };
    if (process.env.DEALFLOW_MODE === "live" && db.settings.mode !== "live") db.settings.mode = "live";
    const deps: Deps = { mailer: mailerFor(db.settings.mode), interpret: defaultInterpreter() };
    const out = await fn(db, deps);
    if (opts.write !== false) await save(db);
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}

export const readDb = <T>(fn: (db: Db) => T) => withDb((db) => fn(db), { write: false });
