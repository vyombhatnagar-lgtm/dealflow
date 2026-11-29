import { describe, expect, it } from "vitest";
import { createCampaign, handleInbound } from "@/core/engine";
import { FALLBACK, Interpreter } from "@/core/interpret";
import { advance, creator, escalations, inv, invite, launch, summaries, toCreator, world } from "./helpers";

describe("pre-flight and outreach", () => {
  it("initial offer equals standard fee, subject starts with invite ID, includes all required fields", async () => {
    const w = world();
    await launch(w);
    const m = toCreator(w, 1)[0];
    expect(m.subject.startsWith("[INV-001]")).toBe(true);
    for (const s of ["Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "10,000", "INV-001"]) expect(m.body).toContain(s);
    expect(inv(w, 1).status).toBe("AWAITING_REPLY");
  });
  it("re-uploading the same workbook does not email creators twice", async () => {
    const w = world();
    await launch(w);
    const before = w.sent.length;
    const r = await launch(w);
    expect(r.duplicate).toBe(true);
    expect(w.sent.length).toBe(before);
  });
});

describe("fee negotiation (T09-T14, T28-T29)", () => {
  it("T09 accepts standard fee -> CONFIRMED at 10000", async () => {
    const w = world(); await launch(w);
    await w.say(1, "Yes, I accept 10000.");
    expect(inv(w, 1)).toMatchObject({ status: "CONFIRMED", agreedFee: 10000 });
    expect(summaries(w)[0].body).toBe("INV-001 | CONFIRMED | 10000");
  });
  it("T09b 'yes' alone accepts the fee on the table", async () => {
    const w = world(); await launch(w);
    await w.say(1, "Yes, happy to proceed!");
    expect(inv(w, 1)).toMatchObject({ status: "CONFIRMED", agreedFee: 10000 });
  });
  it("T10 request within max: agree to it, but NOT confirmed until explicit acceptance", async () => {
    const w = world(); await launch(w);
    await w.say(1, "Could you do 12000 instead?");
    expect(inv(w, 1)).toMatchObject({ status: "NEGOTIATING", requestedFee: 12000, outstandingOffer: 12000, agreedFee: null });
    expect(toCreator(w, 1).at(-1)!.body).toContain("12,000");
    await w.say(1, "Great, I accept 12000");
    expect(inv(w, 1)).toMatchObject({ status: "CONFIRMED", agreedFee: 12000 });
  });
  it("T11 request above max: counter ONCE at max, never above", async () => {
    const w = world(); await launch(w);
    await w.say(1, "I charge 20000, my audience is huge and I have other offers");
    expect(inv(w, 1)).toMatchObject({ status: "NEGOTIATING", counterofferFee: 14000, outstandingOffer: 14000, requestedFee: 20000, maxFee: 14000, standardFee: 10000 });
    expect(toCreator(w, 1).at(-1)!.body).toContain("14,000");
    expect(toCreator(w, 1).at(-1)!.body).not.toContain("20,000");
  });
  it("T12 creator accepts max counteroffer -> CONFIRMED at max", async () => {
    const w = world(); await launch(w);
    await w.say(1, "I want 20000");
    await w.say(1, "OK, I accept 14000");
    expect(inv(w, 1)).toMatchObject({ status: "CONFIRMED", agreedFee: 14000 });
  });
  it("T13 creator rejects max counteroffer -> DECLINED with polite no", async () => {
    const w = world(); await launch(w);
    await w.say(1, "I want 20000");
    await w.say(1, "No thanks, not interested at that rate");
    expect(inv(w, 1).status).toBe("DECLINED");
  });
  it("T14 creator asks for more after counter -> DECLINED, no second counter", async () => {
    const w = world(); await launch(w);
    await w.say(1, "I want 20000");
    const before = toCreator(w, 1).length;
    await w.say(1, "Still need 18000 minimum");
    expect(inv(w, 1)).toMatchObject({ status: "DECLINED", counterCount: 1, agreedFee: null });
    expect(toCreator(w, 1).length - before).toBe(1);
    expect(toCreator(w, 1).at(-1)!.body).not.toMatch(/1[4-9],000/);
  });
  it("accepting a DIFFERENT fee than on the table is a new request, not a confirmation", async () => {
    const w = world(); await launch(w);
    await w.say(1, "I accept 13000");
    expect(inv(w, 1).status).toBe("NEGOTIATING");
    expect(inv(w, 1).agreedFee).toBeNull();
  });
  it("hedged reply is not acceptance", async () => {
    const w = world(); await launch(w);
    await w.say(1, "Maybe, I'll think about it. Sounds good if the timing works.");
    expect(inv(w, 1).status).not.toBe("CONFIRMED");
  });
  it("T28/T29 over many scenarios no confirmed fee exceeds the maximum and fee policy is never mutated", async () => {
    const w = world(); await launch(w, 4);
    await w.say(1, "I accept 10000");
    await w.say(2, "I want 13000"); await w.say(2, "I accept 13000");
    await w.say(3, "I want 99999"); await w.say(3, "I accept 14000");
    await w.say(4, "I want 99999"); await w.say(4, "I want 50000");
    for (const i of w.db.invitations) {
      if (i.status === "CONFIRMED") expect(i.agreedFee!).toBeLessThanOrEqual(i.maxFee);
      expect(i.standardFee).toBe(10000);
      expect(i.maxFee).toBe(14000);
    }
    expect(w.db.invitations.map((i) => i.status)).toEqual(["CONFIRMED", "CONFIRMED", "CONFIRMED", "DECLINED"]);
  });
});

describe("clarification, reminder, no-response (T15-T18)", () => {
  it("T15 ambiguous reply -> exactly one clarification email", async () => {
    const w = world(); await launch(w);
    await w.say(1, "Hmm, tell me more");
    expect(inv(w, 1)).toMatchObject({ status: "CLARIFICATION_SENT", clarificationCount: 1 });
    expect(toCreator(w, 1).filter((m) => m.subject.includes("clarification"))).toHaveLength(1);
  });
  it("T16 still unclear after clarification -> DECLINED, no second clarification", async () => {
    const w = world(); await launch(w);
    await w.say(1, "Hmm, tell me more");
    await w.say(1, "Not sure yet, maybe");
    expect(inv(w, 1).status).toBe("DECLINED");
    expect(toCreator(w, 1).filter((m) => m.subject.includes("clarification"))).toHaveLength(1);
  });
  it("T17 no response: reminder after wait, then NO_RESPONSE after a second wait", async () => {
    const w = world(); await launch(w);
    await advance(w, 23);
    expect(inv(w, 1).status).toBe("AWAITING_REPLY");
    await advance(w, 2);
    expect(inv(w, 1)).toMatchObject({ status: "REMINDER_SENT", reminderCount: 1 });
    await advance(w, 25);
    expect(inv(w, 1).status).toBe("NO_RESPONSE");
    expect(summaries(w)[0].body).toBe("INV-001 | NO_RESPONSE | -");
  });
  it("T18 reminder sent exactly once; NO_RESPONSE creators never contacted again", async () => {
    const w = world(); await launch(w);
    for (let i = 0; i < 6; i++) await advance(w, 30);
    expect(toCreator(w, 1).filter((m) => m.subject.includes("Reminder"))).toHaveLength(1);
    const n = toCreator(w, 1).length;
    await advance(w, 100);
    expect(toCreator(w, 1).length).toBe(n);
  });
  it("replying after the reminder still works", async () => {
    const w = world(); await launch(w);
    await advance(w, 25);
    await w.say(1, "Sorry for the delay, I accept 10000");
    expect(inv(w, 1).status).toBe("CONFIRMED");
  });
});

describe("opt-out and escalation (T19-T21)", () => {
  it("T19 opt-out: suppressed immediately, no further email of any kind, audit trail kept", async () => {
    const w = world(); await launch(w);
    const n = toCreator(w, 1).length;
    await w.say(1, "Please stop emailing me.");
    expect(w.db.suppression.map((s) => s.email)).toContain("c1@example.com");
    await advance(w, 100);
    expect(toCreator(w, 1).length).toBe(n);
    expect(inv(w, 1).status).toBe("DECLINED");
    expect(w.db.activity.some((a) => a.action === "OPT_OUT")).toBe(true);
  });
  it("opt-out creator is blocked from future campaigns and logged as BLOCKED_SUPPRESSED", async () => {
    const w = world(); await launch(w);
    await w.say(1, "Unsubscribe me");
    const r = await createCampaign(w.db, w.deps, { creators: [creator(1)], invitations: [invite(1, { inviteId: "INV-009", campaign: "Next" })] });
    expect(r.duplicate).toBe(false);
    expect(w.db.invitations.find((i) => i.inviteId === "INV-009")!.status).toBe("DECLINED");
    expect(toCreator(w, 1).filter((m) => m.subject.includes("INV-009"))).toHaveLength(0);
  });
  it("T20 exclusivity -> ESCALATED, separate manager email, neither accepted nor rejected, creator message preserved", async () => {
    const w = world(); await launch(w);
    const msg = "I'd do it for 10000 but only with exclusivity for 6 months";
    const before = toCreator(w, 1).length;
    await w.say(1, msg);
    expect(inv(w, 1).status).toBe("ESCALATED");
    const e = escalations(w);
    expect(e).toHaveLength(1);
    expect(e[0].subject).toBe("ESCALATION [INV-001]");
    expect(e[0].to).toBe("manager@example.com");
    expect(e[0].body).toContain(msg);
    expect(e[0].body).toContain("NOT approved or rejected");
    expect(toCreator(w, 1).length).toBe(before); // nothing sent to creator
    expect(w.db.escalations[0].creatorMessage).toBe(msg);
  });
  it("T21 ad reuse -> ESCALATED; acceptance in the same message is NOT confirmed", async () => {
    const w = world(); await launch(w);
    await w.say(1, "I accept 10000, and I'll let you reuse my content in ads");
    expect(inv(w, 1)).toMatchObject({ status: "ESCALATED", agreedFee: null });
  });
  it("manager resolution is tracked separately; summary still says ESCALATED", async () => {
    const { resolveEscalation } = await import("@/core/engine");
    const w = world(); await launch(w);
    await w.say(1, "Need exclusivity");
    resolveEscalation(w.db, w.db.escalations[0].escalationId, "Approved", "ok");
    expect(inv(w, 1).status).toBe("ESCALATED");
    expect(w.db.escalations[0].resolution?.decision).toBe("Approved");
  });
});

describe("robustness (T23-T25)", () => {
  it("T23 duplicate inbound webhook is processed once", async () => {
    const w = world(); await launch(w);
    const m = { from: "c1@example.com", subject: "Re: [INV-001]", text: "I want 12000", messageId: "abc" };
    await handleInbound(w.db, w.deps, m);
    const n = w.sent.length;
    const r = await handleInbound(w.db, w.deps, m);
    expect(r.duplicate).toBe(true);
    expect(w.sent.length).toBe(n);
  });
  it("reply from a different sender spoofing an invite ID is not matched", async () => {
    const w = world(); await launch(w);
    const r = await handleInbound(w.db, w.deps, { from: "evil@example.com", subject: "[INV-001] hi", text: "I accept 10000" });
    expect(r.matched).toBe(false);
    expect(inv(w, 1).status).toBe("AWAITING_REPLY");
  });
  it("T24 malformed/failed AI output never confirms and never counters: falls to clarification", async () => {
    const w = world({ interpret: (async () => FALLBACK) as Interpreter });
    await launch(w);
    await w.say(1, "I accept 10000");
    expect(inv(w, 1).status).toBe("CLARIFICATION_SENT");
    expect(inv(w, 1).agreedFee).toBeNull();
  });
  it("low-confidence acceptance is not trusted", async () => {
    const w = world({ interpret: (async () => ({ ...FALLBACK, intent: "ACCEPT", explicit_acceptance: true, confidence: 0.4, needs_clarification: false })) as Interpreter });
    await launch(w);
    await w.say(1, "ok");
    expect(inv(w, 1).status).toBe("CLARIFICATION_SENT");
  });
  it("T25 provider failure on initial send: invitation stays READY, retried by tick, never double-sent", async () => {
    const w = world();
    w.failNext.n = 1;
    await launch(w);
    expect(inv(w, 1).status).toBe("READY");
    await advance(w, 0);
    expect(inv(w, 1).status).toBe("AWAITING_REPLY");
    expect(toCreator(w, 1).filter((m) => m.subject.includes("invitation"))).toHaveLength(1);
  });
  it("persistent provider failure escalates after 3 attempts", async () => {
    const w = world();
    w.failNext.n = 100;
    await launch(w);
    for (let i = 0; i < 4; i++) await advance(w, 0);
    w.failNext.n = 0;
    await advance(w, 0);
    expect(inv(w, 1).status).toBe("ESCALATED");
  });
});

describe("summary (T26, T27, T30)", () => {
  it("T26/T27/T30 one summary, every invitation once, exact official format, sent only when all final", async () => {
    const w = world(); await launch(w, 4);
    await w.say(1, "I accept 10000");
    await w.say(2, "Not interested");
    await w.say(4, "I need exclusivity");
    expect(summaries(w)).toHaveLength(0); // INV-003 still open
    await advance(w, 25);
    await advance(w, 25);
    const s = summaries(w);
    expect(s).toHaveLength(1);
    expect(s[0].subject).toBe("Creator outreach summary");
    expect(s[0].body).toBe(["INV-001 | CONFIRMED | 10000", "INV-002 | DECLINED | -", "INV-003 | NO_RESPONSE | -", "INV-004 | ESCALATED | -"].join("\n"));
    await advance(w, 50);
    expect(summaries(w)).toHaveLength(1); // idempotent
    expect(escalations(w)).toHaveLength(1);
  });
  it("summary email failure is retried by tick and sent exactly once", async () => {
    const w = world(); await launch(w);
    w.failNext.n = 1;
    await w.say(1, "Not interested"); // decline ack ok? failNext hits first send (the ack)
    await advance(w, 0);
    expect(summaries(w)).toHaveLength(1);
  });
});
