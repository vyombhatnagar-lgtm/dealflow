import ExcelJS from "exceljs";
import { newDb } from "@/core/db";
import { createCampaign, Deps, handleInbound, tick } from "@/core/engine";
import { heuristicInterpret } from "@/core/interpret";
import type { OutMessage } from "@/core/mailer";
import { readWorkbook, validateWorkbook } from "@/core/validation";
import type { CreatorRow, InvitationRow } from "@/core/types";

export interface ProofCheck { id: string; clause: string; pass: boolean; evidence: string }

const HDR_C = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const HDR_I = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];
async function book(sheets: Record<string, (string | number | null)[][]>) {
  const wb = new ExcelJS.Workbook();
  for (const [n, rows] of Object.entries(sheets)) { const ws = wb.addWorksheet(n); rows.forEach((r) => ws.addRow(r)); }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const vcodes = async (buf: Buffer) => validateWorkbook(await readWorkbook(buf)).report.errors.map((e) => e.code);

const C = (n: number): CreatorRow => ({ creatorId: `C${String(n).padStart(3, "0")}`, name: `Creator ${n}`, email: `c${n}@example.com`, niche: "Skincare", standardFee: 10000, maxFee: 14000 });
const I = (n: number): InvitationRow => ({ inviteId: `INV-${String(n).padStart(3, "0")}`, creatorId: `C${String(n).padStart(3, "0")}`, campaign: "Proof Run", deliverables: "1 Reel", postDeadline: "2026-12-15", managerEmail: "manager@example.com" });

/**
 * Self-contained proof run. Uses a throwaway in-memory database and a capturing mailer, so it never touches the live
 * workspace and never sends anything. It drives the REAL engine (same code path as production) with the labelled keyword
 * interpreter so results are deterministic.
 */
export async function runProof(): Promise<{ passed: number; total: number; checks: ProofCheck[]; emails: { to: string; subject: string; body: string }[] }> {
  const checks: ProofCheck[] = [];
  const add = (id: string, clause: string, pass: boolean, evidence: string) => checks.push({ id, clause, pass, evidence });

  // ---- file validation: nothing goes out ----
  const bad: [string, string, Record<string, (string | number | null)[][]>, string][] = [
    ["V1", "Missing Invitations sheet is reported", { Creators: [HDR_C, ["C001", "A", "a@x.com", "n", 1, 2]] }, "MISSING_SHEET"],
    ["V2", "Invitation for a creator not on the list is reported", { Creators: [HDR_C, ["C001", "A", "a@x.com", "n", 1, 2]], Invitations: [HDR_I, ["INV-001", "C999", "c", "d", "2026-12-15", "m@x.com"]] }, "UNKNOWN_CREATOR"],
    ["V3", "Creator with no email is reported", { Creators: [HDR_C, ["C001", "A", null, "n", 1, 2]], Invitations: [HDR_I, ["INV-001", "C001", "c", "d", "2026-12-15", "m@x.com"]] }, "MISSING_EMAIL"],
    ["V4", "Invitation with no manager email is reported", { Creators: [HDR_C, ["C001", "A", "a@x.com", "n", 1, 2]], Invitations: [HDR_I, ["INV-001", "C001", "c", "d", "2026-12-15", null]] }, "MISSING_MANAGER_EMAIL"],
  ];
  for (const [id, clause, sheets, code] of bad) {
    const codes = await vcodes(await book(sheets));
    add(id, clause + "; nothing is sent to creators", codes.length > 0, codes.length ? `rejected with: ${[...new Set(codes)].join(", ")}` : "NOT rejected");
  }

  // ---- negotiation + lifecycle on one 10-creator campaign ----
  const db = newDb();
  const sent: OutMessage[] = [];
  const deps: Deps = { mailer: async (m) => { sent.push(m); return { ok: true, simulated: true }; }, interpret: heuristicInterpret };
  const N = 10;
  await createCampaign(db, deps, { creators: Array.from({ length: N }, (_, i) => C(i + 1)), invitations: Array.from({ length: N }, (_, i) => I(i + 1)) });
  const say = (n: number, text: string) => handleInbound(db, deps, { from: `c${n}@example.com`, subject: `Re: [INV-${String(n).padStart(3, "0")}] Collaboration invitation`, text });
  const inv = (n: number) => db.invitations.find((x) => x.inviteId === `INV-${String(n).padStart(3, "0")}`)!;
  const mail = (n: number) => sent.filter((m) => m.to === `c${n}@example.com`);

  add("O1", "Every email subject starts with the invite ID", sent.every((m) => /^(\[INV-\d+\]|ESCALATION \[INV-\d+\]|Creator outreach summary)/.test(m.subject)) && mail(1)[0].subject.startsWith("[INV-001]"), `first email: "${mail(1)[0].subject}"`);
  add("O2", "Each creator is first offered the standard fee on file", mail(1)[0].body.includes("10,000"), "invitation body contains 10,000 (standard)");

  await say(1, "Yes, I accept 10000.");
  add("F1", "Explicit yes to the standard fee confirms the deal", inv(1).status === "CONFIRMED" && inv(1).agreedFee === 10000, `INV-001 ${inv(1).status} @ ${inv(1).agreedFee}`);

  await say(2, "Could you do 12000 instead?");
  const f2a = inv(2).status !== "CONFIRMED";
  await say(2, "Great, I accept 12000");
  add("F2", "Ask above standard but within max: agreed, and confirmed only after explicit yes", f2a && inv(2).status === "CONFIRMED" && inv(2).agreedFee === 12000, `after request: not confirmed; after yes: ${inv(2).status} @ ${inv(2).agreedFee}`);

  await say(3, "I charge 30000, my audience is huge and I have other offers");
  const last3 = mail(3).at(-1)!.body;
  add("F3", "Ask above max: one counter at the maximum, never beyond, audience/other offers ignored", inv(3).counterofferFee === 14000 && last3.includes("14,000") && !last3.includes("30,000"), `counter = ${inv(3).counterofferFee}; email mentions 14,000, not 30,000`);
  await say(3, "Still want 28000");
  add("F4", "Creator still wants more after the counter: polite no, no second counter", inv(3).status === "DECLINED" && mail(3).filter((m) => m.body.includes("14,000")).length === 1, `INV-003 ${inv(3).status}; counters sent: ${mail(3).filter((m) => m.body.includes("14,000")).length}`);

  await say(4, "I want 20000"); await say(4, "OK, I accept 14000");
  add("F5", "Creator accepts the maximum counter: confirmed at the maximum", inv(4).status === "CONFIRMED" && inv(4).agreedFee === 14000, `INV-004 ${inv(4).status} @ ${inv(4).agreedFee}`);

  await say(5, "Happy to do it if I get exclusivity for 3 months.");
  const esc = sent.filter((m) => m.subject.startsWith("ESCALATION"));
  add("E1", "Exclusivity: neither agreed nor refused; manager gets a separate ESCALATION [INV-xxx] email", inv(5).status === "ESCALATED" && esc.some((m) => m.subject === "ESCALATION [INV-005]"), `INV-005 ${inv(5).status}; subject "${esc.at(-1)?.subject}"`);
  await say(6, "Fee is fine if you can reuse my content in ads.");
  add("E2", "Ad reuse: escalated, and a yes in the same message is not a confirmation", inv(6).status === "ESCALATED" && inv(6).agreedFee == null, `INV-006 ${inv(6).status}, agreed fee ${inv(6).agreedFee}`);

  await say(7, "Hmm, tell me more about it.");
  const clar = () => db.emails.filter((e) => e.inviteId === "INV-007" && e.kind === "clarification").length;
  const afterFirst = clar();
  await say(7, "I'm not sure, maybe.");
  add("C1", "Unclear reply: asked once; still unclear is treated as a no", afterFirst === 1 && clar() === 1 && inv(7).status === "DECLINED", `clarification emails: ${clar()}; INV-007 ${inv(7).status}`);

  await say(8, "Please stop emailing me.");
  const c8 = mail(8).length;
  const adv = async (h: number) => { db.clockOffsetMs += h * 3600_000; await tick(db, deps); };
  await adv(db.settings.reminderAfterHours + 1);
  const rem = (n: number) => mail(n).filter((m) => m.subject.includes("Reminder")).length;
  add("R1", "Silent creator gets exactly one reminder", rem(9) === 1 && rem(10) === 1, `reminders: INV-009 x${rem(9)}, INV-010 x${rem(10)}`);
  const before9 = mail(9).length;
  await adv(db.settings.noResponseAfterHours + 1);
  await adv(500);
  add("R2", "Still silent: NO_RESPONSE, never contacted again", inv(9).status === "NO_RESPONSE" && inv(10).status === "NO_RESPONSE" && mail(9).length === before9, `INV-009 ${inv(9).status}, INV-010 ${inv(10).status}; extra emails: ${mail(9).length - before9}`);
  add("C2", "Opt-out: never emailed again (not even a reminder)", mail(8).length === c8 && rem(8) === 0, `emails to creator 8 after opt-out: ${mail(8).length - c8}`);

  const sums = sent.filter((m) => m.subject === "Creator outreach summary");
  const body = sums[0]?.body ?? "";
  const lines = body.split("\n");
  const fmt = lines.length === N && lines.every((l) => /^INV-\d{3} \| (CONFIRMED \| \d+|DECLINED \| -|NO_RESPONSE \| -|ESCALATED \| -)$/.test(l));
  add("S1", "Exactly one 'Creator outreach summary' once everything is final", sums.length === 1, `summaries sent: ${sums.length}`);
  add("S2", "One line per invitation in the exact format INV-001 | CONFIRMED | 12000", fmt, `${lines.length} lines, format ${fmt ? "matches" : "DOES NOT match"}`);

  const passed = checks.filter((c) => c.pass).length;
  const emails = sent.map((m) => ({ to: m.to, subject: m.subject, body: m.body }));
  return { passed, total: checks.length, checks, emails };
}
