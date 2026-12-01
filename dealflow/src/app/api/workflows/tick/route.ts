import { NextResponse } from "next/server";
import { tick } from "@/core/engine";
import { withDb } from "@/server/store";
import { pollGmail } from "@/server/gmail";
import { pollImap } from "@/server/imap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function run(req: Request, advanceHours = 0) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}` && req.headers.get("x-cron-secret") !== secret)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const inbox = process.env.GMAIL_APP_PASSWORD ? await pollImap() : await pollGmail(); // live Gmail replies first, so the tick below sees them
  const out = await withDb(async (db, deps) => {
    if (advanceHours > 0 && db.settings.mode === "test") db.clockOffsetMs += advanceHours * 3600_000; // test-mode time travel
    return { ...(await tick(db, deps)), inbox, advancedHours: db.settings.mode === "test" ? advanceHours : 0 };
  });
  return NextResponse.json(out);
}
/** Cron entry point (reminders + no-response finalisation). */
export const GET = (req: Request) => run(req);
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { advanceHours?: number };
  return run(req, Number(b.advanceHours) || 0);
}
