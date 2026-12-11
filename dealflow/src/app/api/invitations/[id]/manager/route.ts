import { NextResponse } from "next/server";
import { z } from "zod";
import { managerClose, managerReply } from "@/core/engine";
import { withDb } from "@/server/store";

export const runtime = "nodejs";
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reply"), text: z.string().trim().min(1).max(4000) }),
  z.object({ action: z.literal("confirm"), fee: z.number().positive().max(100_000_000) }),
  z.object({ action: z.literal("decline") }),
]);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  try {
    const inv = await withDb((db, deps) =>
      p.data.action === "reply" ? managerReply(db, deps, id, p.data.text)
        : managerClose(db, deps, id, p.data.action === "confirm" ? "CONFIRMED" : "DECLINED", p.data.action === "confirm" ? p.data.fee : undefined));
    return NextResponse.json({ status: inv.status });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
