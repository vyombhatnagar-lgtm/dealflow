import { gmailConfigured, gmailMailer } from "./gmail";
export interface OutMessage {
  from: string;
  to: string;
  subject: string;
  body: string;
}
export type Mailer = (m: OutMessage) => Promise<{ ok: boolean; providerMessageId?: string; simulated?: boolean; error?: string }>;

/** Test mode: nothing leaves the system. The message is only recorded and flagged SIMULATED. */
export const simulatedMailer: Mailer = async () => ({ ok: true, simulated: true, providerMessageId: `sim_${Math.random().toString(36).slice(2, 10)}` });

/** Live mode via Resend. NOT yet exercised against the real API in this build. */
export const resendMailer = (apiKey: string): Mailer => async (m) => {
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: m.from, to: m.to.split(",").map((x) => x.trim()).filter(Boolean), subject: m.subject, text: m.body }),
    });
    const j = (await r.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!r.ok) return { ok: false, error: j.message || `HTTP ${r.status}` };
    return { ok: true, providerMessageId: j.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
};

/** Live mode via a Google Apps Script web app running in the sender's own Gmail (no app password; see docs/apps-script.gs). */
export const appsScriptMailer = (url: string, token: string): Mailer => async (m) => {
  try {
    const r = await fetch(url, { method: "POST", redirect: "follow", body: JSON.stringify({ token, to: m.to, subject: m.subject, body: m.body }) });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; id?: string; error?: string };
    return j.ok ? { ok: true, providerMessageId: j.id } : { ok: false, error: j.error || `HTTP ${r.status}` };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
};

/** Live mode requires an explicit setting AND a key; otherwise it never silently falls back to sending. */
export function mailerFor(mode: "test" | "live"): Mailer {
  if (mode === "live") {
    if (gmailConfigured()) return gmailMailer;
    const { APPS_SCRIPT_URL: u, CRON_SECRET: t } = process.env;
    if (u && t) return appsScriptMailer(u, t);
    const key = process.env.RESEND_API_KEY;
    if (!key) return async () => ({ ok: false, error: "Live mode enabled but GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN (or APPS_SCRIPT_URL, or RESEND_API_KEY) is not set" });
    return resendMailer(key);
  }
  return simulatedMailer;
}
