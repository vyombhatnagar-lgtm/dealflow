import { NextResponse } from "next/server";
import { withDb } from "@/server/store";
import { loadSample } from "@/server/sample";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Test mode only: fill the workspace with a labelled SAMPLE campaign, run through the real engine. */
export async function POST() {
  const out = await withDb(async (db, deps): Promise<Record<string, unknown>> => {
    if (db.settings.mode !== "test") return { error: "Sample data is disabled in live mode" };
    return { ...(await loadSample(db, deps)) };
  });
  return "error" in out ? NextResponse.json(out, { status: 403 }) : NextResponse.json(out);
}
