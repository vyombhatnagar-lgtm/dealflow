import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { readWorkbook, validateWorkbook } from "@/core/validation";
import { CH, goodCreator, goodInvite, IH, validate, xlsx } from "./helpers";

const codes = (r: { report: { errors: { code: string }[] } }) => r.report.errors.map((e) => e.code);

describe("workbook validation (T01-T08, T22)", () => {
  it("T00 official template parses and is valid", async () => {
    const buf = fs.readFileSync("Glowleaf_Input_Template.xlsx");
    const r = validateWorkbook(await readWorkbook(buf));
    expect(r.report.errors).toEqual([]);
    expect(r.invitations[0]).toMatchObject({ inviteId: "INV-001", creatorId: "C001", postDeadline: "2026-12-15" });
    expect(r.creators[0]).toMatchObject({ standardFee: 10000, maxFee: 14000 });
  });
  it("T01 valid workbook", async () => {
    const r = await validate(await xlsx({ Creators: [CH, goodCreator], Invitations: [IH, goodInvite] }));
    expect(r.report.valid).toBe(true);
  });
  it("T02 missing Creators sheet", async () => {
    const r = await validate(await xlsx({ Invitations: [IH, goodInvite] }));
    expect(codes(r)).toContain("MISSING_SHEET");
    expect(r.report.valid).toBe(false);
  });
  it("T03 missing Invitations sheet", async () => {
    const r = await validate(await xlsx({ Creators: [CH, goodCreator] }));
    expect(codes(r)).toContain("MISSING_SHEET");
  });
  it("T04 invitation for unknown creator", async () => {
    const r = await validate(await xlsx({ Creators: [CH, goodCreator], Invitations: [IH, [...goodInvite.slice(0, 1), "C999", ...goodInvite.slice(2)]] }));
    expect(codes(r)).toContain("UNKNOWN_CREATOR");
  });
  it("T05 creator with no email", async () => {
    const r = await validate(await xlsx({ Creators: [CH, ["C001", "Riya", null, "Skincare", 10000, 14000]], Invitations: [IH, goodInvite] }));
    expect(codes(r)).toContain("MISSING_CREATOR_EMAIL");
  });
  it("T06 invitation with no manager email", async () => {
    const r = await validate(await xlsx({ Creators: [CH, goodCreator], Invitations: [IH, [...goodInvite.slice(0, 5), null]] }));
    expect(codes(r)).toContain("MISSING_MANAGER_EMAIL");
  });
  it("T07 invalid fee values", async () => {
    const r = await validate(await xlsx({ Creators: [CH, ["C001", "Riya", "r@example.com", "S", "abc", -5]], Invitations: [IH, goodInvite] }));
    expect(codes(r).filter((c) => c === "INVALID_FEE")).toHaveLength(2);
  });
  it("T08 max fee below standard fee", async () => {
    const r = await validate(await xlsx({ Creators: [CH, ["C001", "Riya", "r@example.com", "S", 10000, 9000]], Invitations: [IH, goodInvite] }));
    expect(codes(r)).toContain("MAX_BELOW_STANDARD");
  });
  it("T22 duplicate invitation id and duplicate creator+campaign", async () => {
    const r = await validate(await xlsx({ Creators: [CH, goodCreator], Invitations: [IH, goodInvite, goodInvite] }));
    expect(codes(r)).toEqual(expect.arrayContaining(["DUPLICATE_INVITE_ID", "DUPLICATE_INVITATION"]));
  });
  it("duplicate creator id, bad date, invalid email reported together (atomic report)", async () => {
    const r = await validate(
      await xlsx({
        Creators: [CH, goodCreator, goodCreator, ["C002", "B", "not-an-email", "S", 1, 2]],
        Invitations: [IH, [...goodInvite.slice(0, 4), "2026-02-31", "m@example.com"]],
      }),
    );
    expect(codes(r)).toEqual(expect.arrayContaining(["DUPLICATE_CREATOR_ID", "INVALID_EMAIL", "INVALID_DATE"]));
  });
  it("missing column is reported", async () => {
    const r = await validate(await xlsx({ Creators: [CH.slice(0, 5), goodCreator.slice(0, 5)], Invitations: [IH, goodInvite] }));
    expect(codes(r)).toContain("MISSING_COLUMN");
  });
});
