import type { Db } from "@/core/db";
import { createCampaign, Deps, handleInbound, tick } from "@/core/engine";
import type { CreatorRow, InvitationRow } from "@/core/types";

/** Built-in demo roster. Clearly labelled SAMPLE; all addresses are @example.com so nothing real is ever contacted. */
const NAMES: [string, string, number, number][] = [
  ["Riya Kapoor", "Skincare", 10000, 14000], ["Aanya Mehta", "Beauty", 8000, 11000], ["Kabir Shah", "Lifestyle", 12000, 15000],
  ["Meera Nair", "Skincare", 9000, 12000], ["Arjun Rao", "Wellness", 15000, 20000], ["Sana Iyer", "Beauty", 7000, 9500],
  ["Dev Malhotra", "Lifestyle", 10000, 13000], ["Ishita Bose", "Skincare", 11000, 16000], ["Rohan Verma", "Fitness", 6000, 8000],
  ["Tara Singh", "Beauty", 9500, 12500], ["Nikhil Joshi", "Wellness", 14000, 18000], ["Zoya Khan", "Skincare", 8500, 11500],
];
const DELIV = ["1 Reel and 2 Stories", "2 Reels", "1 Reel", "3 Stories", "1 Reel and 1 Post"];
export const SAMPLE_CAMPAIGN = "SAMPLE - Glow Serum Launch";

export const sampleRoster = () => {
  const creators: CreatorRow[] = NAMES.map(([name, niche, standardFee, maxFee], i) => ({
    creatorId: `S${String(i + 1).padStart(3, "0")}`, name, niche, standardFee, maxFee,
    email: `${name.toLowerCase().replace(/ /g, ".")}@example.com`,
  }));
  const invitations: InvitationRow[] = creators.map((c, i) => ({
    inviteId: `SMP-${String(i + 1).padStart(3, "0")}`, creatorId: c.creatorId, campaign: SAMPLE_CAMPAIGN,
    deliverables: DELIV[i % 5], postDeadline: "2026-12-20", managerEmail: "manager@glowleaf.example",
  }));
  return { creators, invitations };
};

/** Creates the sample campaign and plays a mid-flight set of creator replies through the REAL engine (same rules, same code path). */
export async function loadSample(db: Db, deps: Deps) {
  const { creators, invitations } = sampleRoster();
  const r = await createCampaign(db, deps, { creators, invitations });
  if (r.duplicate) return { loaded: false, reason: "Sample data is already loaded." };
  const say = (n: number, text: string) =>
    handleInbound(db, deps, { from: creators[n - 1].email, subject: `Re: [${invitations[n - 1].inviteId}] Collaboration invitation`, text });
  await say(1, "Yes, I accept 10000.");
  await say(2, "Could you do 10000 instead?"); await say(2, "I accept 10000");
  await say(3, "My rate for this is 25000."); await say(3, "OK, I accept 15000.");
  await say(4, "I need 30000, I have other offers."); await say(4, "Still need 28000.");
  await say(5, "Happy to do it, but I'd want exclusivity for 3 months.");
  await say(6, "Fee is fine if you can reuse my content in ads.");
  await say(7, "Hmm, tell me more about it.");
  await say(9, "Please stop emailing me.");
  await say(10, "Not interested, thanks.");
  await say(11, "Could you do 16000?"); await say(11, "I accept 16000");
  await tick(db, deps);
  return { loaded: true, note: "Creators 8 and 12 are left pending so you can reply live or advance the clock." };
}
