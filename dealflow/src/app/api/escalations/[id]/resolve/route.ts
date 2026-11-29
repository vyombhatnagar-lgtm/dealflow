import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveEscalation } from "@/core/engine";
import { withDb } from "@/server/store";

const Body = z.object({ decision: z.string().min(1).max(100), note: z.string().max(1000).default("") });
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  try {
    return NextResponse.json(await withDb((db) => resolveEscalation(db, id, p.data.decision, p.data.note)));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 404 });
  }
}
