import { Invitation, Interpretation } from "./types";

export interface Settings {
  mode: "test" | "live";
  reminderAfterHours: number; // wait before the single reminder (ASSUMPTION: brief does not define it)
  noResponseAfterHours: number; // wait after the reminder before NO_RESPONSE
  minConfidence: number;
  senderEmail: string;
  maxEmailsPerRun: number;
}

export const DEFAULT_SETTINGS: Settings = {
  mode: "test",
  reminderAfterHours: 24,
  noResponseAfterHours: 24,
  minConfidence: 0.7,
  senderEmail: "dealflow@example.com",
  maxEmailsPerRun: 200,
};

export interface Campaign {
  campaignId: string;
  name: string;
  fileHash: string;
  managerEmails: string[];
  createdAt: string;
  summarySentAt: string | null;
  summaryBody: string | null;
}

export interface Creator {
  creatorId: string;
  name: string;
  email: string;
  niche: string;
  standardFee: number;
  maxFee: number;
  createdAt: string;
}

export interface EmailRecord {
  emailId: string;
  campaignId: string | null;
  inviteId: string | null;
  kind: string;
  direction: "OUT" | "IN";
  sender: string;
  recipient: string;
  subject: string;
  body: string;
  providerMessageId: string | null;
  threadId: string | null;
  at: string;
  deliveryStatus: "SIMULATED" | "SENT" | "FAILED" | "BLOCKED_SUPPRESSED" | "RECEIVED";
  idempotencyKey: string | null;
  error?: string;
}

export interface NegotiationEvent {
  eventId: string;
  inviteId: string;
  eventType: string;
  quotedFee: number | null;
  requestedFee: number | null;
  interpretedIntent: string | null;
  systemDecision: string;
  interpretation?: Interpretation;
  at: string;
}

export interface Escalation {
  escalationId: string;
  inviteId: string;
  campaignId: string;
  reason: string;
  creatorMessage: string;
  aiInterpretation: string;
  recommendedAction: string;
  notifiedAt: string | null;
  resolution: { decision: string; note: string; at: string } | null; // manager resolution tracked separately
  createdAt: string;
}

export interface ActivityLog {
  activityId: string;
  inviteId: string | null;
  actorType: "SYSTEM" | "CREATOR" | "AI" | "MANAGER";
  action: string;
  details: string;
  at: string;
}

export interface Db {
  settings: Settings;
  clockOffsetMs: number; // test-mode time travel only
  campaigns: Campaign[];
  creators: Creator[];
  invitations: Invitation[];
  emails: EmailRecord[];
  events: NegotiationEvent[];
  escalations: Escalation[];
  activity: ActivityLog[];
  suppression: { email: string; reason: string; at: string }[];
  seq: number;
}

export const newDb = (): Db => ({
  settings: { ...DEFAULT_SETTINGS },
  clockOffsetMs: 0,
  campaigns: [],
  creators: [],
  invitations: [],
  emails: [],
  events: [],
  escalations: [],
  activity: [],
  suppression: [],
  seq: 0,
});

export const nextId = (db: Db, prefix: string) => `${prefix}_${String(++db.seq).padStart(5, "0")}`;
