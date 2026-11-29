import { NextResponse } from "next/server";
import { newDb } from "@/core/db";
import { withDb } from "@/server/store";

/** Test mode only: wipe all data. */
export async function POST() {
  const ok = await withDb((db) => {
    if (db.settings.mode !== "test") return false;
    Object.assign(db, newDb());
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Reset disabled in live mode" }, { status: 403 });
}
