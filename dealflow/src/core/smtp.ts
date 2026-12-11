import nodemailer from "nodemailer";
import type { Mailer } from "./mailer";

/** The sender's own outbound mail (an invite to a creator that shares the sender inbox, or an escalation to the manager) must never be read back as a creator reply. */
export const isOwnOutbound = (from: string, inReplyTo?: string) => !inReplyTo && from.trim().toLowerCase() === (process.env.GMAIL_USER || "").trim().toLowerCase();

export const smtpConfigured = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

/** Live mode via Gmail SMTP with an app password (GMAIL_USER / GMAIL_APP_PASSWORD). */
export const smtpMailer: Mailer = async (m) => {
  try {
    const t = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } });
    const r = await t.sendMail({ from: `Glowleaf Team <${process.env.GMAIL_USER}>`, to: m.to, subject: m.subject, text: m.body });
    return { ok: true, providerMessageId: r.messageId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
};
