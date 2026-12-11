import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { handleInbound } from "@/core/engine";
import { stripQuoted } from "@/core/quote";
import { isOwnOutbound, smtpConfigured } from "@/core/smtp";
import { withDb } from "./store";

/** Reads unseen replies whose subject carries [INV-xxx] via Gmail IMAP and feeds them to the engine. Other mail is left untouched. */
export async function pollImap(): Promise<{ read: number; error?: string }> {
  if (!smtpConfigured()) return { read: 0 };
  const c = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, logger: false, auth: { user: process.env.GMAIL_USER!, pass: process.env.GMAIL_APP_PASSWORD! } });
  let read = 0;
  try {
    await c.connect();
    const lock = await c.getMailboxLock("INBOX");
    try {
      const uids = (await c.search({ seen: false, subject: "[INV-" }, { uid: true })) || [];
      for (const uid of uids.slice(0, 20)) {
        const msg = await c.fetchOne(String(uid), { source: true }, { uid: true });
        if (!msg || !msg.source) continue;
        const p = await simpleParser(msg.source);
        const from = p.from?.value[0]?.address;
        const text = (p.text || "").trim();
        if (!from || !text || !/\[INV-\d+\]/.test(p.subject || "")) continue;
        if (isOwnOutbound(from, p.inReplyTo)) { await c.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true }); continue; }
        await withDb((db, deps) => handleInbound(db, deps, { from, subject: p.subject || "", text: stripQuoted(text) || text, messageId: p.messageId || `imap_${uid}` }));
        await c.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true }); // only after the engine accepted it
        read++;
      }
    } finally {
      lock.release();
    }
    await c.logout();
    return { read };
  } catch (e) {
    return { read, error: (e as Error).message };
  }
}
