import ExcelJS from "exceljs";
import { CreatorRow, InvitationRow, ValidationIssue, ValidationReport } from "./types";

/** Sheet and column names taken from the official Glowleaf_Input_Template.xlsx. Aliases keep parsing tolerant. */
export const SCHEMA = {
  creatorsSheet: ["creators", "creator roster", "roster"],
  invitationsSheet: ["invitations", "campaign invitations", "invites"],
  creatorCols: {
    creatorId: ["creator_id", "creator id", "id"],
    name: ["name", "creator name"],
    email: ["email", "creator email"],
    niche: ["niche"],
    standardFee: ["standard_fee", "standard fee"],
    maxFee: ["max_fee", "maximum_approved_fee", "max fee", "maximum fee"],
  },
  invitationCols: {
    inviteId: ["invite_id", "invitation_id", "invite id"],
    creatorId: ["creator_id", "creator id", "creator"],
    campaign: ["campaign", "campaign_and_product", "campaign and product"],
    deliverables: ["deliverables"],
    postDeadline: ["post_deadline", "posting_deadline", "deadline"],
    managerEmail: ["manager_email", "brand_manager_email", "manager email"],
  },
} as const;

export type RawRow = Record<string, unknown>;
export interface RawWorkbook {
  creators: { rows: RawRow[]; headers: string[] } | null;
  invitations: { rows: RawRow[]; headers: string[] } | null;
}

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();

function cellToValue(v: ExcelJS.CellValue): unknown {
  if (v == null) return null;
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    const o = v as unknown as Record<string, unknown>;
    if ("result" in o) return o.result;
    if ("text" in o) return o.text;
    if ("richText" in o) return (o.richText as { text: string }[]).map((r) => r.text).join("");
    return null;
  }
  return v;
}

export async function readWorkbook(buf: ArrayBuffer | Buffer): Promise<RawWorkbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as ArrayBuffer);
  const grab = (names: readonly string[]) => {
    const ws = wb.worksheets.find((w) => names.includes(norm(w.name)));
    if (!ws) return null;
    const headers: string[] = [];
    ws.getRow(1).eachCell({ includeEmpty: true }, (c, i) => (headers[i - 1] = norm(cellToValue(c.value))));
    const rows: RawRow[] = [];
    ws.eachRow({ includeEmpty: false }, (row, rn) => {
      if (rn === 1) return;
      const o: RawRow = { __row: rn };
      let any = false;
      headers.forEach((h, i) => {
        const v = cellToValue(row.getCell(i + 1).value);
        if (h) o[h] = v;
        if (v != null && String(v).trim() !== "") any = true;
      });
      if (any) rows.push(o);
    });
    return { rows, headers };
  };
  return { creators: grab(SCHEMA.creatorsSheet), invitations: grab(SCHEMA.invitationsSheet) };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const pick = (row: RawRow, aliases: readonly string[]) => {
  for (const a of aliases) if (a in row) return row[a];
  return undefined;
};
const str = (v: unknown) => (v == null ? "" : String(v).trim());

function parseFee(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : null;
  const s = str(v).replace(/[₹,\s]|rs\.?|inr/gi, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

function parseDate(v: unknown): string | null {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const s = str(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/**
 * Atomic pre-flight validation. Returns every problem found; the caller must send
 * nothing to creators unless `report.valid` is true.
 */
export function validateWorkbook(wb: RawWorkbook): {
  report: ValidationReport;
  creators: CreatorRow[];
  invitations: InvitationRow[];
} {
  const errors: ValidationIssue[] = [];
  const add = (code: string, sheet: string, message: string, row?: number, field?: string) =>
    errors.push({ code, sheet, row, field, message });
  const creators: CreatorRow[] = [];
  const invitations: InvitationRow[] = [];

  if (!wb.creators) add("MISSING_SHEET", "Creators", "Required sheet 'Creators' is missing.");
  if (!wb.invitations) add("MISSING_SHEET", "Invitations", "Required sheet 'Invitations' is missing.");

  const checkCols = (sheet: string, headers: string[], cols: Record<string, readonly string[]>) => {
    let ok = true;
    for (const [field, aliases] of Object.entries(cols)) {
      if (!aliases.some((a) => headers.includes(a))) {
        add("MISSING_COLUMN", sheet, `Required column '${aliases[0]}' is missing.`, undefined, aliases[0]);
        ok = false;
      }
    }
    return ok;
  };

  const creatorColsOk = wb.creators ? checkCols("Creators", wb.creators.headers, SCHEMA.creatorCols) : false;
  const inviteColsOk = wb.invitations ? checkCols("Invitations", wb.invitations.headers, SCHEMA.invitationCols) : false;

  if (wb.creators && creatorColsOk) {
    if (wb.creators.rows.length === 0) add("EMPTY_SHEET", "Creators", "Creators sheet has no rows.");
    const ids = new Set<string>();
    for (const r of wb.creators.rows) {
      const rn = r.__row as number;
      const c = SCHEMA.creatorCols;
      const id = str(pick(r, c.creatorId));
      const name = str(pick(r, c.name));
      const email = str(pick(r, c.email));
      const std = parseFee(pick(r, c.standardFee));
      const max = parseFee(pick(r, c.maxFee));
      if (!id) add("MISSING_VALUE", "Creators", "creator_id is empty.", rn, "creator_id");
      else if (ids.has(id)) add("DUPLICATE_CREATOR_ID", "Creators", `Duplicate creator_id '${id}'.`, rn, "creator_id");
      ids.add(id);
      if (!name) add("MISSING_VALUE", "Creators", `Creator ${id || "?"} has no name.`, rn, "name");
      if (!email) add("MISSING_CREATOR_EMAIL", "Creators", `Creator ${id || "?"} has no email address.`, rn, "email");
      else if (!EMAIL_RE.test(email)) add("INVALID_EMAIL", "Creators", `Creator ${id} has an invalid email '${email}'.`, rn, "email");
      if (std == null) add("INVALID_FEE", "Creators", `Creator ${id}: standard_fee must be a positive number.`, rn, "standard_fee");
      if (max == null) add("INVALID_FEE", "Creators", `Creator ${id}: max_fee must be a positive number.`, rn, "max_fee");
      if (std != null && max != null && max < std)
        add("MAX_BELOW_STANDARD", "Creators", `Creator ${id}: max_fee (${max}) is lower than standard_fee (${std}).`, rn, "max_fee");
      if (id && name && email && std != null && max != null)
        creators.push({ creatorId: id, name, email, niche: str(pick(r, c.niche)), standardFee: std, maxFee: max });
    }
  }

  if (wb.invitations && inviteColsOk) {
    if (wb.invitations.rows.length === 0) add("EMPTY_SHEET", "Invitations", "Invitations sheet has no rows.");
    const known = new Set((wb.creators?.rows ?? []).map((r) => str(pick(r, SCHEMA.creatorCols.creatorId))));
    const ids = new Set<string>();
    const pairs = new Set<string>();
    for (const r of wb.invitations.rows) {
      const rn = r.__row as number;
      const c = SCHEMA.invitationCols;
      const inviteId = str(pick(r, c.inviteId));
      const creatorId = str(pick(r, c.creatorId));
      const campaign = str(pick(r, c.campaign));
      const deliverables = str(pick(r, c.deliverables));
      const managerEmail = str(pick(r, c.managerEmail));
      const rawDate = pick(r, c.postDeadline);
      if (!inviteId) add("MISSING_VALUE", "Invitations", "invite_id is empty.", rn, "invite_id");
      else if (ids.has(inviteId)) add("DUPLICATE_INVITE_ID", "Invitations", `Duplicate invite_id '${inviteId}'.`, rn, "invite_id");
      ids.add(inviteId);
      if (!creatorId) add("MISSING_VALUE", "Invitations", `${inviteId || "?"}: creator_id is empty.`, rn, "creator_id");
      else if (!known.has(creatorId))
        add("UNKNOWN_CREATOR", "Invitations", `${inviteId}: creator '${creatorId}' is not on the Creators sheet.`, rn, "creator_id");
      const pair = `${creatorId}|${campaign.toLowerCase()}`;
      if (creatorId && campaign && pairs.has(pair))
        add("DUPLICATE_INVITATION", "Invitations", `${inviteId}: creator '${creatorId}' is already invited to '${campaign}'.`, rn, "creator_id");
      pairs.add(pair);
      if (!campaign) add("MISSING_VALUE", "Invitations", `${inviteId}: campaign is empty.`, rn, "campaign");
      if (!deliverables) add("MISSING_VALUE", "Invitations", `${inviteId}: deliverables is empty.`, rn, "deliverables");
      if (!managerEmail) add("MISSING_MANAGER_EMAIL", "Invitations", `${inviteId}: no manager email.`, rn, "manager_email");
      else if (!EMAIL_RE.test(managerEmail)) add("INVALID_EMAIL", "Invitations", `${inviteId}: invalid manager email '${managerEmail}'.`, rn, "manager_email");
      const date = parseDate(rawDate);
      if (rawDate == null || str(rawDate) === "") add("MISSING_VALUE", "Invitations", `${inviteId}: post_deadline is empty.`, rn, "post_deadline");
      else if (!date) add("INVALID_DATE", "Invitations", `${inviteId}: post_deadline '${str(rawDate)}' is not a valid date (use YYYY-MM-DD).`, rn, "post_deadline");
      if (inviteId && creatorId && campaign && deliverables && managerEmail && date)
        invitations.push({ inviteId, creatorId, campaign, deliverables, postDeadline: date, managerEmail });
    }
  }

  const report: ValidationReport = {
    valid: errors.length === 0,
    errors,
    creatorCount: wb.creators?.rows.length ?? 0,
    invitationCount: wb.invitations?.rows.length ?? 0,
  };
  return { report, creators, invitations };
}

export function renderValidationReport(r: ValidationReport): string {
  if (r.valid) return "Workbook is valid.";
  const lines = r.errors.map((e) => `- [${e.sheet}${e.row ? ` row ${e.row}` : ""}] ${e.message}`);
  return `Your workbook has ${r.errors.length} problem(s). Nothing was sent to creators.\n\n${lines.join("\n")}\n\nPlease correct the file and upload it again.`;
}
