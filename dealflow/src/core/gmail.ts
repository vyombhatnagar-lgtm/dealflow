import type { Mailer } from "./mailer";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";
export const gmailConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REFRESH_TOKEN);

let cached: { token: string; exp: number } | null = null;
/** OAuth2 refresh-token grant. The access token is cached until just before it expires. */
export async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, refresh_token: process.env.GOOGLE_REFRESH_TOKEN!, grant_type: "refresh_token" }),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!j.access_token) throw new Error(`Google token refresh failed: ${j.error_description || j.error || r.status}`);
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return j.access_token;
}

export async function gmail(path: string, init?: RequestInit) {
  const r = await fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json", ...init?.headers } });
  const j = (await r.json().catch(() => ({}))) as Record<string, any>;
  if (!r.ok) throw new Error(j.error?.message || `Gmail HTTP ${r.status}`);
  return j;
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
/** RFC 2822 message, UTF-8 safe, base64url for the Gmail API. The From header is the authorised account itself. */
export function buildRaw(m: { to: string; subject: string; body: string }) {
  const mime = [`To: ${m.to}`, `Subject: =?UTF-8?B?${b64(m.subject)}?=`, "MIME-Version: 1.0", 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", b64(m.body)].join("\r\n");
  return Buffer.from(mime).toString("base64url");
}

/** Live mode via the Gmail API (OAuth refresh token of the sender account). */
export const gmailMailer: Mailer = async (m) => {
  try {
    const j = await gmail("/messages/send", { method: "POST", body: JSON.stringify({ raw: buildRaw(m) }) });
    return { ok: true, providerMessageId: j.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
};

/** Plain text of a Gmail message payload (text/plain preferred, HTML stripped as a fallback). */
export function extractText(p: any): string {
  const find = (n: any, type: string): string => {
    if (n?.mimeType === type && n.body?.data) return Buffer.from(n.body.data, "base64url").toString("utf8");
    for (const c of n?.parts ?? []) { const t = find(c, type); if (t) return t; }
    return "";
  };
  return find(p, "text/plain") || find(p, "text/html").replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}
