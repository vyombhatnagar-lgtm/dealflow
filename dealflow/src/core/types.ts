/** Official summary statuses (assignment PDF). Internal states never leak into the summary. */
export type FinalStatus = "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";

export type InternalStatus =
  | "READY"
  | "AWAITING_REPLY"
  | "NEGOTIATING"
  | "CLARIFICATION_SENT"
  | "REMINDER_SENT"
  | FinalStatus;

export const TERMINAL: readonly InternalStatus[] = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"];
export const isTerminal = (s: InternalStatus) => TERMINAL.includes(s);

export interface CreatorRow {
  creatorId: string;
  name: string;
  email: string;
  niche: string;
  standardFee: number;
  maxFee: number;
}

export interface InvitationRow {
  inviteId: string;
  creatorId: string;
  campaign: string;
  deliverables: string;
  postDeadline: string; // ISO yyyy-mm-dd
  managerEmail: string;
}

export interface ValidationIssue {
  code: string;
  sheet: string;
  row?: number;
  field?: string;
  message: string;
}

export interface ValidationReport {
  valid: boolean;
  errors: ValidationIssue[];
  creatorCount: number;
  invitationCount: number;
}

export interface Invitation extends InvitationRow {
  campaignId: string;
  status: InternalStatus;
  /** Snapshot of fee policy. Never mutated after creation. */
  standardFee: number;
  maxFee: number;
  requestedFee: number | null;
  counterofferFee: number | null;
  /** The single fee currently on the table that the creator must explicitly accept. */
  outstandingOffer: number;
  agreedFee: number | null;
  counterCount: number;
  reminderCount: number;
  clarificationCount: number;
  lastContactedAt: string | null;
  /** Set once the manager takes over an ESCALATED deal: creator replies are forwarded to them instead of being auto-handled. */
  humanThread?: boolean;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export type Intent = "ACCEPT" | "COUNTEROFFER" | "DECLINE" | "OPT_OUT" | "QUESTION" | "UNCLEAR";

export interface Interpretation {
  intent: Intent;
  requested_fee: number | null;
  explicit_acceptance: boolean;
  accepted_fee: number | null;
  mentions_exclusivity: boolean;
  mentions_ad_reuse: boolean;
  opt_out: boolean;
  needs_clarification: boolean;
  confidence: number;
  reasoning_summary: string;
  source: "claude" | "openrouter" | "heuristic-test-mode" | "fallback";
}
