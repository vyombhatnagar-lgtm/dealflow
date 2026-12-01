import { handleInbound } from "@/core/engine";
import { stripQuoted } from "@/core/quote";
import { extractText, gmail, gmailConfigured } from "@/core/gmail";
import { withDb } from "./store";

const header = (m: any, n: string) => (m.payload?.headers ?? []).find((h: any) => h.name.toLowerCase() === n)?.value ?? "";

/** Reads unread replies in threads DEALFLOW started (a SENT message exists) and feeds them to the engine. Other mail is never touched. */
export async function pollGmail(): Promise<{ read: number; error?: string }> {
  if (!gmailConfigured()) return { read: 0 };
  let read = 0;
  try {
    const list = await gmail("/messages?q=" + encodeURIComponent("is:unread in:inbox") + "&maxResults=20");
    for (const { id, threadId } of (list.messages ?? []) as { id: string; threadId: string }[]) {
      const th = await gmail(`/threads/${threadId}?format=minimal`);
      if (!(th.messages ?? []).some((x: any) => (x.labelIds ?? []).includes("SENT"))) continue;
      const m = await gmail(`/messages/${id}?format=full`);
      const from = (header(m, "from").match(/<(.+)>/) || [null, header(m, "from")])[1];
      const text = extractText(m.payload);
      if (!from || !text) continue;
      await withDb((db, deps) => handleInbound(db, deps, { from, subject: header(m, "subject"), text: stripQuoted(text) || text, messageId: id }));
      await gmail(`/messages/${id}/modify`, { method: "POST", body: JSON.stringify({ removeLabelIds: ["UNREAD"] }) }); // only after the engine accepted it
      read++;
    }
    return { read };
  } catch (e) {
    return { read, error: (e as Error).message };
  }
}
