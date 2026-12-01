import { gmailConfigured, gmailMailer } from "./gmail";
import { smtpConfigured, smtpMailer } from "./smtp";
export interface OutMessage {
  from: string;
  to: string;
  subject: string;
  body: string;
}
export type Mailer = (m: OutMessage) => Promise<{ ok: boolean; providerMessageId?: string; simulated?: boolean; error?: string }>;

/** Test mode: nothing leaves the system. The message is only recorded and flagged SIMULATED. */
export const simulatedMailer: Mailer = async () => ({ ok: true, simulated: true, providerMessageId: `sim_${Math.random().toString(36).slice(2, 10)}` });

export function mailerFor(mode: "test" | "live"): Mailer {
  if (mode !== "live") return simulatedMailer;
  if (gmailConfigured()) return gmailMailer;
  if (smtpConfigured()) return smtpMailer;
  return async () => ({ ok: false, error: "Live mode enabled but GMAIL_USER + GMAIL_APP_PASSWORD (or GOOGLE_* OAuth variables) are not set" });
}
