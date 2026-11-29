import { NextResponse } from "next/server";
import { readDb } from "@/server/store";
import { campaignView, overview } from "@/server/view";

export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json(
    await readDb((db) => ({
      overview: overview(db),
      campaigns: db.campaigns.map((c) => campaignView(db, c.campaignId)),
      emails: db.emails.slice(-200).reverse(),
      activity: db.activity.slice(-100).reverse(),
      events: db.events.slice(-300),
      escalations: db.escalations.slice().reverse(),
      suppression: db.suppression,
      settings: db.settings,
      creators: db.creators,
      ai: process.env.ANTHROPIC_API_KEY ? "claude" : "heuristic-test-mode",
    })),
  );
}
