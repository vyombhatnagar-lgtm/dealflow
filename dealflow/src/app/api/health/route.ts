import { NextResponse } from "next/server";
import { persistenceKind } from "@/server/store";

export const dynamic = "force-dynamic";
export function GET() {
  return NextResponse.json({
    status: "ok",
    service: "dealflow",
    persistence: persistenceKind(),
    ai: process.env.ANTHROPIC_API_KEY ? "claude" : "heuristic-test-mode",
    emailMode: process.env.DEALFLOW_MODE === "live" ? "live" : "test",
  });
}
