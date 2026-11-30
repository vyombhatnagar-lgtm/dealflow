import { expect, it } from "vitest";
import { runProof } from "@/server/proof";

it("proof run proves every rule in the brief", async () => {
  const r = await runProof();
  expect(r.checks.filter((c) => !c.pass)).toEqual([]);
  expect(r.passed).toBe(r.total);
});
