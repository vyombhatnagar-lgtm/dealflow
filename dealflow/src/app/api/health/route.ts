import { NextResponse } from "next/server";
import { persistenceKind } from "@/server/store";
import { aiStatus } from "@/core/openrouter";

export const dynamic = "force-dynamic";
export function GET() {
  return NextResponse.json({
    status: "ok",
    service: "dealflow",
    persistence: persistenceKind(),
    ai: aiStatus(),
    emailMode: process.env.DEALFLOW_MODE === "live" ? "live" : "test",
  });
}
