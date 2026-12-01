import { NextResponse } from "next/server";
import { persistenceKind } from "@/server/store";
import { aiStatus } from "@/core/openrouter";
import { neonPing, useNeon } from "@/server/neon";

export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "dealflow",
    persistence: persistenceKind(),
    database: useNeon() ? await neonPing() : null,
    ai: aiStatus(),
    mail: process.env.GOOGLE_REFRESH_TOKEN ? "gmail-api" : process.env.APPS_SCRIPT_URL ? "gmail-via-apps-script" : process.env.RESEND_API_KEY ? "resend" : "none",
    emailMode: process.env.DEALFLOW_MODE === "live" ? "live" : "test",
  });
}
