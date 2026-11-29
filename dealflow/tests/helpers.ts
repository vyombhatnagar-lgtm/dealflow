import ExcelJS from "exceljs";
import { newDb, Db } from "@/core/db";
import { createCampaign, Deps, handleInbound, tick } from "@/core/engine";
import { heuristicInterpret, Interpreter } from "@/core/interpret";
import { Mailer, OutMessage } from "@/core/mailer";
import { CreatorRow, InvitationRow } from "@/core/types";
import { readWorkbook, validateWorkbook } from "@/core/validation";

export const creator = (n: number, over: Partial<CreatorRow> = {}): CreatorRow => ({
  creatorId: `C00${n}`, name: `Creator ${n}`, email: `c${n}@example.com`, niche: "Skincare", standardFee: 10000, maxFee: 14000, ...over,
});
export const invite = (n: number, over: Partial<InvitationRow> = {}): InvitationRow => ({
  inviteId: `INV-00${n}`, creatorId: `C00${n}`, campaign: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories",
  postDeadline: "2026-12-15", managerEmail: "manager@example.com", ...over,
});

export interface World { db: Db; sent: OutMessage[]; deps: Deps; failNext: { n: number }; say: (n: number, text: string) => ReturnType<typeof handleInbound>; }

export function world(opts: { interpret?: Interpreter } = {}): World {
  const db = newDb();
  const sent: OutMessage[] = [];
  const failNext = { n: 0 };
  const mailer: Mailer = async (m) => {
    if (failNext.n > 0) { failNext.n--; return { ok: false, error: "provider down" }; }
    sent.push(m);
    return { ok: true, simulated: true, providerMessageId: `m${sent.length}` };
  };
  const deps: Deps = { mailer, interpret: opts.interpret ?? heuristicInterpret };
  const say = (n: number, text: string) =>
    handleInbound(db, deps, { from: `c${n}@example.com`, subject: `Re: [INV-00${n}] Collaboration invitation`, text });
  return { db, sent, deps, failNext, say };
}

export async function launch(w: World, n = 1, creatorOver: Partial<CreatorRow>[] = []) {
  const creators = Array.from({ length: n }, (_, i) => creator(i + 1, creatorOver[i] ?? {}));
  const invitations = Array.from({ length: n }, (_, i) => invite(i + 1));
  return createCampaign(w.db, w.deps, { creators, invitations });
}

export const inv = (w: World, n: number) => w.db.invitations.find((i) => i.inviteId === `INV-00${n}`)!;
export const toCreator = (w: World, n: number) => w.sent.filter((m) => m.to === `c${n}@example.com`);
export const summaries = (w: World) => w.sent.filter((m) => m.subject === "Creator outreach summary");
export const escalations = (w: World) => w.sent.filter((m) => m.subject.startsWith("ESCALATION"));
export const advance = async (w: World, hours: number) => { w.db.clockOffsetMs += hours * 3600_000; return tick(w.db, w.deps); };

export async function xlsx(sheets: Record<string, (string | number | null)[][]>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = wb.addWorksheet(name);
    rows.forEach((r) => ws.addRow(r));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export const validate = async (buf: Buffer) => validateWorkbook(await readWorkbook(buf));

export const CH = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
export const IH = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];
export const goodCreator = ["C001", "Riya", "riya@example.com", "Skincare", 10000, 14000];
export const goodInvite = ["INV-001", "C001", "Glow Serum Launch", "1 Reel", "2026-12-15", "m@example.com"];
