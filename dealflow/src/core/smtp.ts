import nodemailer from "nodemailer";
import type { Mailer } from "./mailer";

export const smtpConfigured = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

/** Live mode via Gmail SMTP with an app password (GMAIL_USER / GMAIL_APP_PASSWORD). */
export const smtpMailer: Mailer = async (m) => {
  try {
    const t = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } });
    const r = await t.sendMail({ from: process.env.GMAIL_USER, to: m.to, subject: m.subject, text: m.body });
    return { ok: true, providerMessageId: r.messageId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
};
