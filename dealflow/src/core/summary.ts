import { FinalStatus, Invitation, isTerminal } from "./types";

export const SUMMARY_SUBJECT = "Creator outreach summary";

export function finalStatusOf(inv: Invitation): FinalStatus | null {
  return isTerminal(inv.status) ? (inv.status as FinalStatus) : null;
}

/** One line per invitation: `INV-001 | CONFIRMED | 12000`; dash for non-confirmed. */
export function formatSummary(invs: Invitation[]): string {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const inv of invs) {
    if (seen.has(inv.inviteId)) continue;
    seen.add(inv.inviteId);
    const st = finalStatusOf(inv);
    if (!st) throw new Error(`Invitation ${inv.inviteId} is not final`);
    const fee = st === "CONFIRMED" && inv.agreedFee != null ? String(inv.agreedFee) : "-";
    lines.push(`${inv.inviteId} | ${st} | ${fee}`);
  }
  return lines.join("\n");
}

export const allFinal = (invs: Invitation[]) => invs.length > 0 && invs.every((i) => isTerminal(i.status));
