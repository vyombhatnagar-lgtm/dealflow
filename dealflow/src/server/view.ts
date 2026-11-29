import { Db } from "@/core/db";
import { currentSummary } from "@/core/engine";
import { isTerminal } from "@/core/types";

export function campaignView(db: Db, campaignId: string) {
  const camp = db.campaigns.find((c) => c.campaignId === campaignId);
  if (!camp) return null;
  const invs = db.invitations.filter((i) => i.campaignId === campaignId);
  const counts: Record<string, number> = {};
  for (const i of invs) counts[i.status] = (counts[i.status] || 0) + 1;
  return {
    ...camp,
    invitations: invs.map((i) => ({ ...i, creatorName: db.creators.find((c) => c.creatorId === i.creatorId)?.name ?? i.creatorId })),
    counts,
    complete: invs.length > 0 && invs.every((i) => isTerminal(i.status)),
    summary: currentSummary(db, campaignId),
    confirmedCommitment: invs.reduce((s, i) => s + (i.status === "CONFIRMED" ? i.agreedFee ?? 0 : 0), 0),
    approvedCeiling: invs.reduce((s, i) => s + i.maxFee, 0),
  };
}

export function overview(db: Db) {
  const invs = db.invitations;
  const by = (s: string) => invs.filter((i) => i.status === s).length;
  const pending = invs.filter((i) => ["AWAITING_REPLY", "NEGOTIATING", "CLARIFICATION_SENT", "REMINDER_SENT", "READY"].includes(i.status)).length;
  return {
    campaigns: db.campaigns.length,
    activeCampaigns: db.campaigns.filter((c) => !c.summarySentAt).length,
    invitations: invs.length,
    confirmed: by("CONFIRMED"),
    declined: by("DECLINED"),
    noResponse: by("NO_RESPONSE"),
    escalated: by("ESCALATED"),
    pending,
    openEscalations: db.escalations.filter((e) => !e.resolution).length,
    confirmedCommitment: invs.reduce((s, i) => s + (i.status === "CONFIRMED" ? i.agreedFee ?? 0 : 0), 0),
    approvedCeiling: invs.reduce((s, i) => s + i.maxFee, 0),
    mode: db.settings.mode,
    clockOffsetHours: Math.round(db.clockOffsetMs / 3600_000),
  };
}
