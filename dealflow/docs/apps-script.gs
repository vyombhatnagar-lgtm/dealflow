// DEALFLOW mail bridge. Paste into script.google.com while signed in to the sender Gmail.
// 1) Set TOKEN to the same value as CRON_SECRET in Vercel.  2) Deploy > New deployment > Web app > Execute as: Me, Access: Anyone.
// 3) Run everyMinute once (authorise), then Triggers > Add trigger > everyMinute > Time-driven > every minute.
const TOKEN = "PASTE_THE_SAME_SECRET_AS_CRON_SECRET";
const APP = "https://dealflow-one-pi.vercel.app";

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// DEALFLOW -> creator (called by the app for every outgoing email)
function doPost(e) {
  const b = JSON.parse(e.postData.contents);
  if (b.token !== TOKEN) return out({ ok: false, error: "bad token" });
  try { GmailApp.sendEmail(b.to, b.subject, b.body, { name: "DEALFLOW" }); return out({ ok: true, id: Utilities.getUuid() }); }
  catch (x) { return out({ ok: false, error: String(x) }); }
}

// creator -> DEALFLOW, plus timers (reminders / no-response)
function everyMinute() {
  const me = Session.getEffectiveUser().getEmail();
  GmailApp.search("is:unread in:inbox").slice(0, 20).forEach(function (t) {
    // only threads DEALFLOW started (we sent a message in them): never read or forward unrelated mail
    if (!t.getMessages().some(function (m) { return m.getFrom().indexOf(me) >= 0; })) return;
    t.getMessages().filter(function (m) { return m.isUnread(); }).forEach(function (m) {
      const from = (m.getFrom().match(/<(.+)>/) || [null, m.getFrom()])[1];
      const r = UrlFetchApp.fetch(APP + "/api/emails/webhook", { method: "post", contentType: "application/json", headers: { "x-webhook-secret": TOKEN }, muteHttpExceptions: true,
        payload: JSON.stringify({ from: from, subject: m.getSubject(), text: m.getPlainBody(), messageId: m.getId() }) });
      if (r.getResponseCode() === 200) m.markRead(); // only after the app accepted it
    });
  });
  UrlFetchApp.fetch(APP + "/api/workflows/tick", { method: "post", contentType: "application/json", headers: { "x-cron-secret": TOKEN }, payload: "{}", muteHttpExceptions: true });
}
