import { NextResponse } from "next/server";
import { renderValidationReport, validateWorkbook, workbookFromRequest } from "@/server/intake";

export const runtime = "nodejs";
/** Pre-flight check only. Never sends anything. */
export async function POST(req: Request) {
  try {
    const { report } = validateWorkbook(await workbookFromRequest(req));
    return NextResponse.json({ ...report, message: renderValidationReport(report) }, { status: report.valid ? 200 : 422 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
