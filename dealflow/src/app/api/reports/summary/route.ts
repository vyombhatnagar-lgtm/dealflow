import { NextResponse } from "next/server";
import { currentSummary } from "@/core/engine";
import { readDb } from "@/server/store";

export const dynamic = "force-dynamic";
/** Returns the summary body (exact required format) once every invitation is final. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("campaignId");
  const out = await readDb((db) => {
    const c = id ? db.campaigns.find((x) => x.campaignId === id) : db.campaigns[db.campaigns.length - 1];
    if (!c) return null;
    return { campaignId: c.campaignId, subject: "Creator outreach summary", body: currentSummary(db, c.campaignId), sentAt: c.summarySentAt, complete: currentSummary(db, c.campaignId) !== null };
  });
  return out ? NextResponse.json(out) : NextResponse.json({ error: "No campaign" }, { status: 404 });
}
