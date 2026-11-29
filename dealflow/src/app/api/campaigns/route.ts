import { NextResponse } from "next/server";
import { createCampaign } from "@/core/engine";
import { renderValidationReport, validateWorkbook, workbookFromRequest } from "@/server/intake";
import { readDb, withDb } from "@/server/store";
import { campaignView } from "@/server/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await readDb((db) => db.campaigns.map((c) => campaignView(db, c.campaignId))));
}

/** Validate the whole workbook first; if anything is wrong, return 422 and send NOTHING. */
export async function POST(req: Request) {
  let wb;
  try {
    wb = await workbookFromRequest(req);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  const { report, creators, invitations } = validateWorkbook(wb);
  if (!report.valid) return NextResponse.json({ ...report, message: renderValidationReport(report), emailsSent: 0 }, { status: 422 });
  const out = await withDb(async (db, deps) => {
    const r = await createCampaign(db, deps, { creators, invitations });
    return { duplicate: r.duplicate, campaign: campaignView(db, r.campaign.campaignId) };
  });
  return NextResponse.json(out, { status: out.duplicate ? 200 : 201 });
}
