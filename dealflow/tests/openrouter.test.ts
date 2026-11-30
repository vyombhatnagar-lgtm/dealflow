import { describe, expect, it, vi } from "vitest";
import { makeOpenRouterInterpreter, openRouterKeys, selectInterpreter } from "@/core/openrouter";

const input = { inviteId: "INV-001", creatorName: "A", campaign: "C", outstandingOffer: 10000, history: "", reply: "I accept 10000" };
const good = { intent: "ACCEPT", requested_fee: null, explicit_acceptance: true, accepted_fee: 10000, mentions_exclusivity: false, mentions_ad_reuse: false, opt_out: false, needs_clarification: false, confidence: 0.9, reasoning_summary: "yes" };
const ok = (obj: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(obj) } }] }), { status: 200 });
const bad = (s: number) => new Response("{}", { status: s });
const used = (f: ReturnType<typeof vi.fn>) => f.mock.calls.map((c) => (c[1].headers as Record<string, string>).Authorization.replace("Bearer ", ""));

describe("OpenRouter key/model rotation", () => {
  it("skips a dead key and uses the next one, then prefers the working key", async () => {
    const f = vi.fn().mockResolvedValueOnce(bad(401)).mockResolvedValue(ok(good));
    const i = makeOpenRouterInterpreter(["k1", "k2"], ["m1"], f as unknown as typeof fetch);
    const r = await i(input);
    expect(r.source).toBe("openrouter");
    expect(r.explicit_acceptance).toBe(true);
    expect(used(f)).toEqual(["k1", "k2"]);
    await i(input);
    expect(used(f)[2]).toBe("k2"); // sticks to the key that worked
  });
  it("rate-limited on every key moves to the next model", async () => {
    const f = vi.fn().mockResolvedValueOnce(bad(429)).mockResolvedValueOnce(bad(429)).mockResolvedValue(ok(good));
    const r = await makeOpenRouterInterpreter(["k1", "k2"], ["m1", "m2"], f as unknown as typeof fetch)(input);
    expect(r.source).toBe("openrouter");
    expect(JSON.parse(f.mock.calls[2][1].body).model).toBe("m2");
  });
  it("everything failing returns the safe fallback that can never confirm", async () => {
    const f = vi.fn().mockResolvedValue(bad(500));
    const r = await makeOpenRouterInterpreter(["k1"], ["m1"], f as unknown as typeof fetch)(input);
    expect(r.source).toBe("fallback");
    expect(r.explicit_acceptance).toBe(false);
  });
  it("garbage model output is rejected, not trusted", async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: "sure thing!" } }] }), { status: 200 }));
    const r = await makeOpenRouterInterpreter(["k1"], ["m1"], f as unknown as typeof fetch)(input);
    expect(r.source).toBe("fallback");
  });
  it("reads keys from env list; selects heuristic when nothing is set", () => {
    expect(openRouterKeys({ OPENROUTER_API_KEYS: "a, b\nc", OPENROUTER_API_KEY: "a" } as unknown as NodeJS.ProcessEnv)).toEqual(["a", "b", "c"]);
    expect(typeof selectInterpreter({} as unknown as NodeJS.ProcessEnv)).toBe("function");
  });
});
