import { describe, expect, it } from "vitest";
import { matchInvitation } from "../src/core/engine";

const db: any = {
  creators: [{ creatorId: "C1", email: "squad_1+c1@x.co" }],
  invitations: [
    { inviteId: "INV-001", campaignId: "old", creatorId: "C1", status: "ESCALATED" },
    { inviteId: "INV-001", campaignId: "new", creatorId: "C1", status: "AWAITING_REPLY" },
  ],
};
describe("matchInvitation", () => {
  it("prefers the live campaign and ignores +tags", () => {
    expect(matchInvitation(db, "squad_1@x.co", "Re: [INV-001] hi")?.campaignId).toBe("new");
  });
  it("rejects a different sender", () => {
    expect(matchInvitation(db, "other@x.co", "Re: [INV-001] hi")).toBeNull();
  });
});
