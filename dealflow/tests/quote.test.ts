import { describe, it, expect } from "vitest";
import { stripQuoted } from "@/core/quote";
import { mailerFor } from "@/core/mailer";

describe("live email", () => {
  it("keeps only the creator's own words", () => {
    expect(stripQuoted("Yes, I accept.\n\nOn Tue, 1 Dec 2026, DEALFLOW <a@b.com> wrote:\n> Our offer: INR 10,000")).toBe("Yes, I accept.");
  });
  it("live mode without credentials fails loudly, never simulates", async () => {
    delete process.env.APPS_SCRIPT_URL; delete process.env.RESEND_API_KEY;
    const r = await mailerFor("live")({ from: "a@b.com", to: "c@d.com", subject: "s", body: "b" });
    expect(r.ok).toBe(false);
    expect(r.simulated).toBeUndefined();
  });
});

import { buildRaw, extractText } from "@/core/gmail";
describe("gmail helpers", () => {
  it("builds a UTF-8 safe raw message", () => {
    const raw = Buffer.from(buildRaw({ to: "a@b.com", subject: "Hi ₹", body: "Fee ₹5000" }), "base64url").toString();
    expect(raw).toContain("To: a@b.com");
    expect(raw).toContain(`Subject: =?UTF-8?B?${Buffer.from("Hi ₹").toString("base64")}?=`);
  });
  it("extracts text/plain from nested parts, else strips html", () => {
    const d = (s: string) => Buffer.from(s).toString("base64url");
    expect(extractText({ mimeType: "multipart/alternative", parts: [{ mimeType: "text/html", body: { data: d("<b>no</b>") } }, { mimeType: "text/plain", body: { data: d("yes") } }] })).toBe("yes");
    expect(extractText({ mimeType: "text/html", body: { data: d("<p>Hello&nbsp;<b>there</b></p>") } })).toBe("Hello there");
  });
});
