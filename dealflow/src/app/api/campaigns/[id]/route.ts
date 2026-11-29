import { NextResponse } from "next/server";
import { readDb } from "@/server/store";
import { campaignView } from "@/server/view";

export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await readDb((db) => campaignView(db, id));
  return v ? NextResponse.json(v) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
