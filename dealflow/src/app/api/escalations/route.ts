import { NextResponse } from "next/server";
import { readDb } from "@/server/store";

export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json(await readDb((db) => db.escalations.map((e) => ({ ...e, invitation: db.invitations.find((i) => i.inviteId === e.inviteId) }))));
}
