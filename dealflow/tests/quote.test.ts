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
