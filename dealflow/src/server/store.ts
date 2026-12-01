import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { get, put } from "@vercel/blob";
import { Db, DEFAULT_SETTINGS, newDb } from "@/core/db";
import { Deps } from "@/core/engine";
import { selectInterpreter } from "@/core/openrouter";
import { mailerFor } from "@/core/mailer";
import { neonTransaction, useNeon } from "./neon";

/**
 * Persistence: whole-state JSON document.
 *  - BLOB_READ_WRITE_TOKEN set (Vercel Blob store connected to the project) -> durable, shared across serverless instances.
 *  - otherwise a local file (.data/db.json, or /tmp on Vercel: EPHEMERAL, not shared between instances).
 * Blob access mode must match the store: DEALFLOW_BLOB_ACCESS=private (default) or public.
 */
const FILE = process.env.DEALFLOW_DATA_PATH || (process.env.VERCEL ? path.join(os.tmpdir(), "dealflow-db.json") : path.join(process.cwd(), ".data", "db.json"));
const BLOB_PATH = "dealflow/state.json";
const BLOB_ACCESS = (process.env.DEALFLOW_BLOB_ACCESS === "public" ? "public" : "private") as "public" | "private";
const useBlob = () => !!process.env.BLOB_READ_WRITE_TOKEN;
export const persistenceKind = () => (useNeon() ? "neon-postgres" : useBlob() ? "vercel-blob" : "file");

async function load(): Promise<Db> {
  try {
    if (useBlob()) {
      const r = await get(BLOB_PATH, { access: BLOB_ACCESS, useCache: false });
      if (!r || r.statusCode !== 200) return newDb(); // first run: nothing stored yet
      const text = await new Response(r.stream).text();
      return { ...newDb(), ...JSON.parse(text) };
    }
    return { ...newDb(), ...JSON.parse(await fs.readFile(FILE, "utf8")) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return newDb();
    throw e;
  }
}

async function save(db: Db) {
  if (useBlob()) {
    await put(BLOB_PATH, JSON.stringify(db), {
      access: BLOB_ACCESS,
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
    });
    return;
  }
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(db));
}

let queue: Promise<unknown> = Promise.resolve();

const counts = (d: Db) => ({ campaigns: d.campaigns.length, invitations: d.invitations.length, emails: d.emails.length });

/** Serialises all mutations: Neon row lock when DATABASE_URL is set (safe across instances), otherwise an in-process queue. */
export function withDb<T>(fn: (db: Db, deps: Deps) => Promise<T> | T, opts: { write?: boolean } = { write: true }): Promise<T> {
  const prepare = (raw: Db) => {
    const db: Db = { ...newDb(), ...raw };
    db.settings = { ...DEFAULT_SETTINGS, ...db.settings };
    if (process.env.DEALFLOW_MODE === "live" && db.settings.mode !== "live") db.settings.mode = "live";
    if (db.settings.mode === "live" && process.env.SENDER_EMAIL) db.settings.senderEmail = process.env.SENDER_EMAIL;
    return { db, deps: { mailer: mailerFor(db.settings.mode), interpret: selectInterpreter() } as Deps };
  };
  const run = queue.then(async () => {
    if (useNeon()) {
      return neonTransaction<Db, T>(
        () => load(), // first run: carry over whatever the Blob/file store held
        async (raw) => {
          const { db, deps } = prepare(raw);
          const result = await fn(db, deps);
          return { result, next: opts.write !== false ? db : null };
        },
        counts,
      );
    }
    const { db, deps } = prepare(await load());
    const out = await fn(db, deps);
    if (opts.write !== false) await save(db);
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}

export const readDb = <T>(fn: (db: Db) => T) => withDb((db) => fn(db), { write: false });
