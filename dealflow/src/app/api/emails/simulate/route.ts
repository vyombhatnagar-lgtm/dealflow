import { NextResponse } from "next/server";
import { z } from "zod";
import { handleInbound } from "@/core/engine";
import { withDb } from "@/server/store";

export const runtime = "nodejs";
const Body = z.object({ from: z.string().min(3), subject: z.string().default(""), text: z.string().min(1) });

/** Test mode only: inject a creator reply as if it arrived by email. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  const out = await withDb(async (db, deps): Promise<Record<string, unknown>> => {
    if (db.settings.mode !== "test") return { error: "Simulation is disabled in live mode" };
    return { ...(await handleInbound(db, deps, parsed.data)) };
  });
  return "error" in out ? NextResponse.json(out, { status: 403 }) : NextResponse.json(out);
}
