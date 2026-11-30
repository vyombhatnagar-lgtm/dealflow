import { NextResponse } from "next/server";
import { runProof } from "@/server/proof";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Runs the brief's scenarios on a throwaway in-memory database. Read-only with respect to the workspace; sends nothing. */
export async function GET() {
  return NextResponse.json(await runProof());
}
