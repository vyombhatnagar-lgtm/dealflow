import { NextResponse } from "next/server";
import { z } from "zod";
import { withDb } from "@/server/store";
import { gmailConfigured } from "@/core/gmail";
import { smtpConfigured } from "@/core/smtp";

const mailReady = () => gmailConfigured() || smtpConfigured();

export const dynamic = "force-dynamic";
const Body = z.object({
  reminderAfterHours: z.number().positive().max(720).optional(),
  noResponseAfterHours: z.number().positive().max(720).optional(),
  minConfidence: z.number().min(0.5).max(1).optional(),
  senderEmail: z.string().email().optional(),
  mode: z.enum(["test", "live"]).optional(),
  confirmLive: z.boolean().optional(),
});

export async function GET() {
  return NextResponse.json(await withDb((db) => ({ ...db.settings, suppression: db.suppression, liveReady: mailReady() }), { write: false }));
}
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  const { confirmLive, ...patch } = p.data;
  if (patch.mode === "live" && (!confirmLive || !mailReady()))
    return NextResponse.json({ error: "Live mode needs Gmail (GMAIL_USER + GMAIL_APP_PASSWORD, or the OAuth variables) configured and explicit confirmation." }, { status: 400 });
  return NextResponse.json(await withDb((db) => Object.assign(db.settings, patch)));
}
