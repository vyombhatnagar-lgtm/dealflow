import { NextResponse } from "next/server";
import { z } from "zod";
import { handleInbound } from "@/core/engine";
import { withDb } from "@/server/store";
import { stripQuoted } from "@/core/quote";

export const runtime = "nodejs";
const Body = z.object({ from: z.string().min(3), subject: z.string().default(""), text: z.string().min(1), messageId: z.string().optional() });

/** Inbound creator reply. If WEBHOOK_SECRET is set, requests must carry it in `x-webhook-secret`. */
export async function POST(req: Request) {
  const secret = process.env.WEBHOOK_SECRET || process.env.CRON_SECRET;
  if (secret && req.headers.get("x-webhook-secret") !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload", details: parsed.error.flatten() }, { status: 400 });
  const out = await withDb((db, deps) => handleInbound(db, deps, { ...parsed.data, text: stripQuoted(parsed.data.text) || parsed.data.text }));
  return NextResponse.json(out);
}
