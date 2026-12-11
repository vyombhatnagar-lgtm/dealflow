import { createHash } from "node:crypto";
import { applyBackstops, Interpreter } from "./interpret";
import { Mailer } from "./mailer";
import { Campaign, Db, EmailRecord, Escalation, nextId } from "./db";
import { canConfirm, decideFee } from "./fee";
import { assertTransition } from "./state";
import { allFinal, formatSummary, SUMMARY_SUBJECT } from "./summary";
import { CreatorRow, Interpretation, Invitation, InvitationRow, InternalStatus, isTerminal } from "./types";

export interface Deps {
  mailer: Mailer;
  interpret: Interpreter;
}

const nowOf = (db: Db) => new Date(Date.now() + db.clockOffsetMs);
const iso = (d: Date) => d.toISOString();
const MAX_INITIAL_SEND_ATTEMPTS = 3;

function log(db: Db, inviteId: string | null, actorType: "SYSTEM" | "CREATOR" | "AI" | "MANAGER", action: string, details: string) {
  db.activity.push({ activityId: nextId(db, "act"), inviteId, actorType, action, details, at: iso(nowOf(db)) });
}

function setStatus(db: Db, inv: Invitation, to: InternalStatus, note?: string) {
  if (inv.status !== to || to === "NEGOTIATING") assertTransition(inv.status, to);
  const from = inv.status;
  inv.status = to;
  if (note) inv.note = note;
  inv.updatedAt = iso(nowOf(db));
  log(db, inv.inviteId, "SYSTEM", "STATUS_CHANGE", `${from} -> ${to}${note ? ` (${note})` : ""}`);
}

function event(db: Db, inv: Invitation, eventType: string, systemDecision: string, extra: Partial<{ quotedFee: number; requestedFee: number; intent: string; interp: Interpretation }> = {}) {
  db.events.push({
    eventId: nextId(db, "evt"),
    inviteId: inv.inviteId,
    eventType,
    quotedFee: extra.quotedFee ?? null,
    requestedFee: extra.requestedFee ?? null,
    interpretedIntent: extra.intent ?? null,
    systemDecision,
    interpretation: extra.interp,
    at: iso(nowOf(db)),
  });
}

export const isSuppressed = (db: Db, email: string) => db.suppression.some((s) => s.email === email.toLowerCase());

/** Single outbound gate: idempotency + suppression check + provider call + persistence of every attempt. */
async function send(
  db: Db,
  deps: Deps,
  m: { to: string; subject: string; body: string; kind: string; key: string; inviteId: string | null; campaignId: string | null; toCreator: boolean },
): Promise<boolean> {
  if (db.emails.some((e) => e.idempotencyKey === m.key && e.deliveryStatus !== "FAILED")) return true; // already sent
  const base: Omit<EmailRecord, "deliveryStatus"> = {
    emailId: nextId(db, "eml"),
    campaignId: m.campaignId,
    inviteId: m.inviteId,
    kind: m.kind,
    direction: "OUT",
    sender: db.settings.senderEmail,
    recipient: m.to,
    subject: m.subject,
    body: m.body,
    providerMessageId: null,
    threadId: m.inviteId,
    at: iso(nowOf(db)),
    idempotencyKey: m.key,
  };
  if (m.toCreator && isSuppressed(db, m.to)) {
    db.emails.push({ ...base, deliveryStatus: "BLOCKED_SUPPRESSED" });
    log(db, m.inviteId, "SYSTEM", "EMAIL_BLOCKED", `Recipient ${m.to} is on the suppression list`);
    return false;
  }
  const res = await deps.mailer({ from: db.settings.senderEmail, to: m.to, subject: m.subject, body: m.body });
  db.emails.push({
    ...base,
    providerMessageId: res.providerMessageId ?? null,
    deliveryStatus: res.ok ? (res.simulated ? "SIMULATED" : "SENT") : "FAILED",
    error: res.error,
  });
  if (!res.ok) log(db, m.inviteId, "SYSTEM", "EMAIL_FAILED", `${m.kind}: ${res.error}`);
  return res.ok;
}

const fmt = (n: number) => n.toLocaleString("en-IN");

function sig(inv: Invitation) {
  return `\n\nInvitation ID: ${inv.inviteId}\nPlease reply to this email and keep the invitation ID in the subject.\n\nThe Glowleaf team`;
}

function initialBody(inv: Invitation, c: { name: string }) {
  return `Hi ${c.name},\n\nWe'd love to work with you on "${inv.campaign}".\n\nDeliverables: ${inv.deliverables}\nPosting deadline: ${inv.postDeadline}\nOur offer: INR ${fmt(inv.standardFee)}\n\nTo accept, reply "I accept INR ${fmt(inv.standardFee)}". If you'd like to discuss the fee, tell us the amount you have in mind.${sig(inv)}`;
}

// ---------------------------------------------------------------- campaign creation

export function hashWorkbook(creators: CreatorRow[], invitations: InvitationRow[]) {
  return createHash("sha256").update(JSON.stringify({ creators, invitations })).digest("hex");
}

export async function createCampaign(
  db: Db,
  deps: Deps,
  input: { creators: CreatorRow[]; invitations: InvitationRow[] },
): Promise<{ campaign: Campaign; duplicate: boolean }> {
  const fileHash = hashWorkbook(input.creators, input.invitations);
  const existing = db.campaigns.find((c) => c.fileHash === fileHash);
  if (existing) return { campaign: existing, duplicate: true }; // idempotent re-upload

  const now = iso(nowOf(db));
  const names = [...new Set(input.invitations.map((i) => i.campaign))];
  const campaign: Campaign = {
    campaignId: nextId(db, "cmp"),
    name: names.join(" / "),
    fileHash,
    managerEmails: [...new Set(input.invitations.map((i) => i.managerEmail.toLowerCase()))],
    createdAt: now,
    summarySentAt: null,
    summaryBody: null,
  };
  db.campaigns.push(campaign);

  for (const c of input.creators) {
    const ex = db.creators.find((x) => x.creatorId === c.creatorId);
    if (ex) Object.assign(ex, { name: c.name, email: c.email, niche: c.niche, standardFee: c.standardFee, maxFee: c.maxFee });
    else db.creators.push({ ...c, createdAt: now });
  }

  for (const row of input.invitations) {
    const cr = input.creators.find((c) => c.creatorId === row.creatorId)!;
    db.invitations.push({
      ...row,
      campaignId: campaign.campaignId,
      status: "READY",
      standardFee: cr.standardFee,
      maxFee: cr.maxFee,
      requestedFee: null,
      counterofferFee: null,
      outstandingOffer: cr.standardFee, // initial offer ALWAYS equals the standard fee
      agreedFee: null,
      counterCount: 0,
      reminderCount: 0,
      clarificationCount: 0,
      lastContactedAt: null,
      note: null,
      createdAt: now,
      updatedAt: now,
    });
    log(db, row.inviteId, "SYSTEM", "INVITATION_CREATED", `${row.campaign} for ${cr.name}`);
  }

  await sendInitialOutreach(db, deps, campaign.campaignId);
  await checkCompletion(db, deps, campaign.campaignId);
  return { campaign, duplicate: false };
}

async function sendInitialOutreach(db: Db, deps: Deps, campaignId: string) {
  for (const inv of db.invitations.filter((i) => i.campaignId === campaignId && i.status === "READY")) {
    const cr = db.creators.find((c) => c.creatorId === inv.creatorId)!;
    if (isSuppressed(db, cr.email)) {
      setStatus(db, inv, "DECLINED", "Creator is on the suppression list; not contacted");
      continue;
    }
    const failures = db.emails.filter((e) => e.campaignId === inv.campaignId && e.inviteId === inv.inviteId && e.kind === "initial" && e.deliveryStatus === "FAILED").length;
    if (failures >= MAX_INITIAL_SEND_ATTEMPTS) {
      await escalate(db, deps, inv, {
        reason: `Initial email could not be delivered after ${failures} attempts.`,
        creatorMessage: "(no creator message; delivery failed)",
        aiInterpretation: "n/a",
        recommendedAction: "Check the creator's email address and contact them another way.",
      });
      continue;
    }
    const ok = await send(db, deps, {
      to: cr.email,
      subject: `[${inv.inviteId}] Collaboration invitation: ${inv.campaign}`,
      body: initialBody(inv, cr),
      kind: "initial",
      key: `${inv.inviteId}:initial`,
      inviteId: inv.inviteId,
      campaignId,
      toCreator: true,
    });
    if (ok) {
      inv.lastContactedAt = iso(nowOf(db));
      setStatus(db, inv, "AWAITING_REPLY");
      event(db, inv, "INITIAL_OFFER", "Offered standard fee", { quotedFee: inv.standardFee });
    }
  }
}

// ---------------------------------------------------------------- inbound replies

/** Invite tag in a subject, e.g. [INV-001], [CRE-7]: any ID the uploaded sheet uses, not only INV-###. */
export const INVITE_TAG = /\[([A-Za-z][A-Za-z0-9]*-[A-Za-z0-9-]+)\]/;
const MGR_SUBJECT = /^\s*(?:(?:re|fwd?)\s*:\s*)*(?:ESCALATION|CREATOR REPLY)\s*\[([^\]\s]+)\]/i;
const norm = (e: string) => e.trim().toLowerCase().replace(/\+[^@]*@/, "@"); // gmail +tags reach the same inbox but reply From drops the tag

export function matchInvitation(db: Db, from: string, subject: string): Invitation | null {
  const m = INVITE_TAG.exec(subject || "");
  const f = norm(from);
  const ofSender = (i: Invitation) => norm(db.creators.find((c) => c.creatorId === i.creatorId)?.email ?? "") === f;
  if (m) {
    // invite ids repeat across campaigns: prefer the live one sent to this sender, newest first
    const same = db.invitations.filter((i) => i.inviteId.toLowerCase() === m[1].toLowerCase());
    if (same.length) return [...same].reverse().find((i) => ofSender(i) && !isTerminal(i.status)) ?? [...same].reverse().find(ofSender) ?? null; // null: ID matches but sender is not the invited creator
  }
  const mine = db.invitations.filter((i) => ofSender(i) && !isTerminal(i.status));
  return mine.length === 1 ? mine[0] : null;
}

export async function handleInbound(
  db: Db,
  deps: Deps,
  msg: { from: string; subject: string; text: string; messageId?: string },
): Promise<{ matched: boolean; duplicate: boolean; inviteId?: string; status?: InternalStatus; note?: string }> {
  const messageId = msg.messageId || createHash("sha1").update(`${msg.from}|${msg.subject}|${msg.text}`).digest("hex");
  if (db.emails.some((e) => e.direction === "IN" && e.providerMessageId === messageId)) return { matched: true, duplicate: true };

  // The manager answering an ESCALATION / CREATOR REPLY mail by email: relay it to the creator (same as the dashboard panel).
  const mm = MGR_SUBJECT.exec(msg.subject || "");
  const mgrInv = mm && [...db.invitations].reverse().find((i) => i.inviteId.toLowerCase() === mm[1].toLowerCase() && i.status === "ESCALATED" && norm(i.managerEmail) === norm(msg.from));
  if (mgrInv) {
    db.emails.push({
      emailId: nextId(db, "eml"), campaignId: mgrInv.campaignId, inviteId: mgrInv.inviteId, kind: "manager_email", direction: "IN",
      sender: msg.from, recipient: db.settings.senderEmail, subject: msg.subject, body: msg.text, providerMessageId: messageId,
      threadId: mgrInv.inviteId, at: iso(nowOf(db)), deliveryStatus: "RECEIVED", idempotencyKey: null,
    });
    await managerReply(db, deps, mgrInv.inviteId, msg.text);
    return { matched: true, duplicate: false, inviteId: mgrInv.inviteId, status: mgrInv.status, note: "Manager email relayed to creator" };
  }

  const inv = matchInvitation(db, msg.from, msg.subject);
  db.emails.push({
    emailId: nextId(db, "eml"),
    campaignId: inv?.campaignId ?? null,
    inviteId: inv?.inviteId ?? null,
    kind: "reply",
    direction: "IN",
    sender: msg.from,
    recipient: db.settings.senderEmail,
    subject: msg.subject,
    body: msg.text,
    providerMessageId: messageId,
    threadId: inv?.inviteId ?? null,
    at: iso(nowOf(db)),
    deliveryStatus: "RECEIVED",
    idempotencyKey: null,
  });
  if (!inv) {
    log(db, null, "SYSTEM", "UNMATCHED_INBOUND", `From ${msg.from}: "${msg.subject}"`);
    return { matched: false, duplicate: false };
  }
  log(db, inv.inviteId, "CREATOR", "REPLY_RECEIVED", msg.text.slice(0, 300));

  const cr = db.creators.find((c) => c.creatorId === inv.creatorId)!;
  const history = db.emails
    .filter((e) => e.campaignId === inv.campaignId && e.inviteId === inv.inviteId)
    .map((e) => `${e.direction === "OUT" ? "BRAND" : "CREATOR"}: ${e.body}`)
    .join("\n---\n");
  const raw = await deps.interpret({
    inviteId: inv.inviteId,
    creatorName: cr.name,
    campaign: inv.campaign,
    outstandingOffer: inv.outstandingOffer,
    history,
    reply: msg.text,
  });
  const interp = applyBackstops(raw, msg.text);
  log(db, inv.inviteId, "AI", "INTERPRETED", `${interp.intent} conf=${interp.confidence} src=${interp.source}: ${interp.reasoning_summary}`);

  // Opt-out is honoured in EVERY state, before anything else.
  if (interp.opt_out) {
    if (!isSuppressed(db, cr.email)) db.suppression.push({ email: cr.email.toLowerCase(), reason: `Opt-out via ${inv.inviteId}`, at: iso(nowOf(db)) });
    event(db, inv, "OPT_OUT", "Added to suppression list; no further email", { intent: interp.intent, interp });
    log(db, inv.inviteId, "SYSTEM", "OPT_OUT", `${cr.email} suppressed`);
    // ASSUMPTION (needs confirmation): opt-out is reported as DECLINED. The brief defines only four statuses.
    if (!isTerminal(inv.status)) setStatus(db, inv, "DECLINED", "Creator opted out of email");
    await checkCompletion(db, deps, inv.campaignId);
    return { matched: true, duplicate: false, inviteId: inv.inviteId, status: inv.status };
  }

  if (inv.status === "ESCALATED" && inv.humanThread) {
    // The manager took over this deal: forward the creator's reply to them; the rules engine stays out of it.
    event(db, inv, "CREATOR_REPLY_TO_MANAGER", "Forwarded to manager (human-handled thread)", { intent: interp.intent, interp });
    await send(db, deps, {
      to: inv.managerEmail,
      subject: `CREATOR REPLY [${inv.inviteId}]`,
      body: `${cr.name} <${cr.email}> replied on ${inv.inviteId} (${inv.campaign}):\n\n"${msg.text}"\n\nAI reading: ${interp.intent}${interp.requested_fee != null ? `, fee ${interp.requested_fee}` : ""}${interp.explicit_acceptance ? ", looks like an explicit acceptance" : ""}.\nReply or confirm the deal from the Negotiation Room in the dashboard.`,
      kind: "manager_notice",
      key: `${inv.inviteId}:mgrnotice:${messageId}`,
      inviteId: inv.inviteId,
      campaignId: inv.campaignId,
      toCreator: false,
    });
    return { matched: true, duplicate: false, inviteId: inv.inviteId, status: inv.status, note: "Forwarded to manager" };
  }

  if (isTerminal(inv.status)) {
    event(db, inv, "LATE_REPLY", `Ignored: invitation already ${inv.status}`, { intent: interp.intent, interp });
    return { matched: true, duplicate: false, inviteId: inv.inviteId, status: inv.status, note: "Invitation already final" };
  }

  await decide(db, deps, inv, cr.name, cr.email, msg.text, interp);
  await checkCompletion(db, deps, inv.campaignId);
  return { matched: true, duplicate: false, inviteId: inv.inviteId, status: inv.status };
}

async function reply(db: Db, deps: Deps, inv: Invitation, to: string, kind: string, subjectTail: string, body: string) {
  const n = db.emails.filter((e) => e.campaignId === inv.campaignId && e.inviteId === inv.inviteId && e.direction === "OUT").length;
  const ok = await send(db, deps, {
    to,
    subject: `[${inv.inviteId}] ${subjectTail}`,
    body: body + sig(inv),
    kind,
    key: `${inv.inviteId}:${kind}:${n}`,
    inviteId: inv.inviteId,
    campaignId: inv.campaignId,
    toCreator: true,
  });
  if (ok) inv.lastContactedAt = iso(nowOf(db));
  return ok;
}

async function decide(db: Db, deps: Deps, inv: Invitation, name: string, email: string, text: string, i: Interpretation) {
  const sys = db.settings;

  // 1. Terms the brief does not cover: neither accept nor reject. Human decision.
  if (i.mentions_exclusivity || i.mentions_ad_reuse) {
    const what = [i.mentions_exclusivity && "exclusivity", i.mentions_ad_reuse && "reuse of content in ads"].filter(Boolean).join(" and ");
    event(db, inv, "ESCALATION", `Creator raised ${what}; brief does not cover it`, { intent: i.intent, interp: i });
    await escalate(db, deps, inv, {
      reason: `Creator asked about ${what}. The campaign brief does not mention it, so the system has neither accepted nor declined.`,
      creatorMessage: text,
      aiInterpretation: `${i.intent} (confidence ${i.confidence}, via ${i.source}): ${i.reasoning_summary}`,
      recommendedAction: `Decide whether ${what} can be offered, and at what fee, then reply to ${name} (${email}) directly.`,
    });
    return;
  }

  // 2. Decline
  if (i.intent === "DECLINE") {
    event(db, inv, "CREATOR_DECLINED", "Marked DECLINED", { intent: i.intent, interp: i, quotedFee: inv.outstandingOffer });
    setStatus(db, inv, "DECLINED", "Creator declined");
    await reply(db, deps, inv, email, "decline_ack", "Thanks for letting us know", `Hi ${name},\n\nThank you for letting us know. We understand and hope to work together another time.`);
    return;
  }

  // 3. Explicit acceptance of the exact fee on the table
  if (i.intent === "ACCEPT" || i.explicit_acceptance) {
    const c = canConfirm({
      outstandingOffer: inv.outstandingOffer,
      acceptedFee: i.accepted_fee,
      explicitAcceptance: i.explicit_acceptance,
      confidence: i.confidence,
      maxFee: inv.maxFee,
      minConfidence: sys.minConfidence,
    });
    if (c.ok) {
      inv.agreedFee = c.fee;
      event(db, inv, "DEAL_CONFIRMED", `Confirmed at ${c.fee}`, { intent: i.intent, interp: i, quotedFee: c.fee });
      setStatus(db, inv, "CONFIRMED", `Agreed fee ${c.fee}`);
      await reply(db, deps, inv, email, "confirmation", `Confirmed: ${inv.campaign}`, `Hi ${name},\n\nWonderful, it's confirmed at INR ${fmt(c.fee)} for ${inv.deliverables}, posting by ${inv.postDeadline}. We'll be in touch with next steps.`);
      return;
    }
    // Accepted a *different* fee than on the table: that is a new request, not an acceptance.
    if (i.explicit_acceptance && i.accepted_fee != null && i.accepted_fee !== inv.outstandingOffer && i.confidence >= sys.minConfidence) {
      return negotiate(db, deps, inv, name, email, i.accepted_fee, i);
    }
    return clarify(db, deps, inv, name, email, i, c.reason);
  }

  // 4. Fee request
  if (i.intent === "COUNTEROFFER" && i.requested_fee != null && i.confidence >= sys.minConfidence) {
    return negotiate(db, deps, inv, name, email, i.requested_fee, i);
  }

  // 5. Anything else (unclear, question, low confidence, malformed AI): clarify once, then decline.
  return clarify(db, deps, inv, name, email, i, "Reply was unclear");
}

async function negotiate(db: Db, deps: Deps, inv: Invitation, name: string, email: string, R: number, i: Interpretation) {
  inv.requestedFee = R;
  const d = decideFee({ standardFee: inv.standardFee, maxFee: inv.maxFee, requestedFee: R, counterCount: inv.counterCount });
  if (d.action === "DECLINE") {
    event(db, inv, "NEGOTIATION_DECLINE", d.reason, { requestedFee: R, intent: i.intent, interp: i });
    setStatus(db, inv, "DECLINED", "Requested fee above maximum after counteroffer");
    await reply(db, deps, inv, email, "polite_no", "Thank you for your reply", `Hi ${name},\n\nThank you for your interest. Unfortunately we can't go beyond our previous offer, so we won't be able to proceed this time. We hope to work together in future.`);
    return;
  }
  let body: string;
  let tail: string;
  if (d.action === "CONFIRM_REQUEST") {
    inv.outstandingOffer = d.fee;
    body = `Hi ${name},\n\nWe can agree to INR ${fmt(d.fee)} for ${inv.deliverables}. To confirm, please reply "I accept INR ${fmt(d.fee)}".`;
    tail = `We can do INR ${fmt(d.fee)}`;
    event(db, inv, "REQUEST_AGREED_PENDING_ACCEPTANCE", `Agreed to request ${d.fee}; awaiting explicit acceptance`, { requestedFee: R, quotedFee: d.fee, intent: i.intent, interp: i });
  } else if (d.action === "COUNTER_AT_MAX") {
    inv.counterCount += 1;
    inv.counterofferFee = d.fee;
    inv.outstandingOffer = d.fee;
    body = `Hi ${name},\n\nThank you for your reply. The most we can offer for ${inv.deliverables} is INR ${fmt(d.fee)}. If that works for you, please reply "I accept INR ${fmt(d.fee)}".`;
    tail = `Our best offer: INR ${fmt(d.fee)}`;
    event(db, inv, "COUNTEROFFER_AT_MAX", `Countered once at maximum ${d.fee}`, { requestedFee: R, quotedFee: d.fee, intent: i.intent, interp: i });
  } else {
    inv.outstandingOffer = d.fee;
    body = `Hi ${name},\n\nOur offer for ${inv.deliverables} is INR ${fmt(d.fee)}. To confirm, please reply "I accept INR ${fmt(d.fee)}".`;
    tail = `Our offer: INR ${fmt(d.fee)}`;
    event(db, inv, "HOLD_STANDARD", "Requested fee not above standard; standard fee restated", { requestedFee: R, quotedFee: d.fee, intent: i.intent, interp: i });
  }
  const ok = await reply(db, deps, inv, email, d.action.toLowerCase(), tail, body);
  setStatus(db, inv, "NEGOTIATING", ok ? undefined : "Email delivery failed; will retry");
}

async function clarify(db: Db, deps: Deps, inv: Invitation, name: string, email: string, i: Interpretation, why: string) {
  if (inv.clarificationCount >= 1) {
    event(db, inv, "UNCLEAR_AFTER_CLARIFICATION", "Marked DECLINED", { intent: i.intent, interp: i });
    setStatus(db, inv, "DECLINED", "Reply still unclear after one clarification");
    await reply(db, deps, inv, email, "unclear_close", "Closing this invitation", `Hi ${name},\n\nWe couldn't confirm the details, so we're closing this invitation for now. You're welcome to get in touch if you'd like to revisit it.`);
    return;
  }
  const ok = await reply(
    db, deps, inv, email, "clarification", "Quick clarification needed",
    `Hi ${name},\n\nThanks for your reply. We want to be sure we understand: our offer is INR ${fmt(inv.outstandingOffer)} for ${inv.deliverables}. Could you tell us clearly whether you accept this fee, or what fee you'd like?`,
  );
  if (ok) {
    inv.clarificationCount += 1; // only counted once the email actually went out
    event(db, inv, "CLARIFICATION_SENT", why, { intent: i.intent, interp: i });
    setStatus(db, inv, "CLARIFICATION_SENT");
  }
}

// ---------------------------------------------------------------- escalation

async function escalate(
  db: Db,
  deps: Deps,
  inv: Invitation,
  e: { reason: string; creatorMessage: string; aiInterpretation: string; recommendedAction: string },
) {
  if (isTerminal(inv.status)) return;
  const cr = db.creators.find((c) => c.creatorId === inv.creatorId)!;
  const esc: Escalation = {
    escalationId: nextId(db, "esc"),
    inviteId: inv.inviteId,
    campaignId: inv.campaignId,
    ...e,
    notifiedAt: null,
    resolution: null,
    createdAt: iso(nowOf(db)),
  };
  db.escalations.push(esc);
  const wasReady = inv.status === "READY";
  if (wasReady) inv.status = "AWAITING_REPLY"; // satisfy the transition table for delivery-failure escalations
  setStatus(db, inv, "ESCALATED", e.reason);
  await notifyEscalation(db, deps, esc, inv, cr);
}

async function notifyEscalation(db: Db, deps: Deps, esc: Escalation, inv: Invitation, cr: { name: string; email: string; niche: string }) {
  const body = [
    `Invitation: ${inv.inviteId}`,
    `Creator: ${cr.name} <${cr.email}> (${cr.niche}), ${inv.creatorId}`,
    `Campaign: ${inv.campaign}`,
    `Deliverables: ${inv.deliverables}`,
    `Fee on file: standard INR ${fmt(inv.standardFee)}, approved maximum INR ${fmt(inv.maxFee)}`,
    ``,
    `Creator's original message:`,
    `"${esc.creatorMessage}"`,
    ``,
    `Why this needs you: ${esc.reason}`,
    `AI interpretation: ${esc.aiInterpretation}`,
    `Recommended next action: ${esc.recommendedAction}`,
    ``,
    `Note: the system has NOT approved or rejected the requested condition. No reply has been sent to the creator.`,
  ].join("\n");
  const ok = await send(db, deps, {
    to: inv.managerEmail,
    subject: `ESCALATION [${inv.inviteId}]`, // exact subject from the assignment
    body,
    kind: "escalation",
    key: `${inv.inviteId}:escalation:${esc.escalationId}`,
    inviteId: inv.inviteId,
    campaignId: inv.campaignId,
    toCreator: false,
  });
  if (ok) esc.notifiedAt = iso(nowOf(db));
}

const escalatedInv = (db: Db, inviteId: string) => {
  const inv = [...db.invitations].reverse().find((i) => i.inviteId === inviteId && i.status === "ESCALATED");
  if (!inv) throw new Error(`${inviteId} is not an escalated invitation`);
  return inv;
};

/** Manager types a message; it goes to the creator and the thread becomes human-handled until the deal is closed. */
export async function managerReply(db: Db, deps: Deps, inviteId: string, text: string) {
  const inv = escalatedInv(db, inviteId);
  const cr = db.creators.find((c) => c.creatorId === inv.creatorId)!;
  if (isSuppressed(db, cr.email)) throw new Error("Creator opted out of email");
  const ok = await reply(db, deps, inv, cr.email, "manager_reply", `Re: ${inv.campaign}`, text.trim());
  if (!ok) throw new Error("Email could not be delivered");
  inv.humanThread = true;
  log(db, inviteId, "MANAGER", "MANAGER_REPLY_SENT", text.slice(0, 300));
  return inv;
}

/** Manager closes a human-handled deal: CONFIRMED at an agreed fee (emails the creator) or DECLINED. */
export async function managerClose(db: Db, deps: Deps, inviteId: string, outcome: "CONFIRMED" | "DECLINED", fee?: number) {
  const inv = escalatedInv(db, inviteId);
  const cr = db.creators.find((c) => c.creatorId === inv.creatorId)!;
  if (outcome === "CONFIRMED") {
    if (!fee || fee <= 0) throw new Error("Enter the agreed fee");
    inv.agreedFee = fee;
    event(db, inv, "DEAL_CONFIRMED", `Manager confirmed at ${fee}`, { quotedFee: fee });
    setStatus(db, inv, "CONFIRMED", `Agreed fee ${fee} (manager)`);
    await reply(db, deps, inv, cr.email, "confirmation", `Confirmed: ${inv.campaign}`, `Hi ${cr.name},\n\nWonderful, it's confirmed at INR ${fmt(fee)} for ${inv.deliverables}, posting by ${inv.postDeadline}. We'll be in touch with next steps.`);
  } else {
    event(db, inv, "CREATOR_DECLINED", "Manager closed the deal as declined");
    setStatus(db, inv, "DECLINED", "Closed by manager");
  }
  inv.humanThread = false;
  log(db, inviteId, "MANAGER", "DEAL_CLOSED", outcome);
  await checkCompletion(db, deps, inv.campaignId);
  return inv;
}

export function resolveEscalation(db: Db, escalationId: string, decision: string, note: string) {
  const esc = db.escalations.find((e) => e.escalationId === escalationId);
  if (!esc) throw new Error("Escalation not found");
  esc.resolution = { decision, note, at: iso(nowOf(db)) };
  log(db, esc.inviteId, "MANAGER", "ESCALATION_RESOLVED", `${decision}: ${note}`);
  // Deliberately does NOT change the invitation status: the official summary keeps reporting ESCALATED.
  return esc;
}

// ---------------------------------------------------------------- timers (reminder / no-response)

export async function tick(db: Db, deps: Deps): Promise<{ reminders: number; noResponse: number; retried: number }> {
  const now = nowOf(db).getTime();
  let reminders = 0, noResponse = 0, retried = 0;
  const hours = (h: number) => h * 3600_000;

  for (const camp of db.campaigns) {
    // retry initial sends that failed
    if (db.invitations.some((i) => i.campaignId === camp.campaignId && i.status === "READY")) {
      await sendInitialOutreach(db, deps, camp.campaignId);
      retried++;
    }
    // retry unsent escalation notifications
    for (const esc of db.escalations.filter((e) => e.campaignId === camp.campaignId && !e.notifiedAt)) {
      const inv = db.invitations.find((i) => i.inviteId === esc.inviteId)!;
      const cr = db.creators.find((c) => c.creatorId === inv.creatorId)!;
      await notifyEscalation(db, deps, esc, inv, cr);
    }
    for (const inv of db.invitations.filter((i) => i.campaignId === camp.campaignId && ["AWAITING_REPLY", "NEGOTIATING", "CLARIFICATION_SENT", "REMINDER_SENT"].includes(i.status))) {
      if (!inv.lastContactedAt) continue;
      const elapsed = now - new Date(inv.lastContactedAt).getTime();
      if (inv.reminderCount === 0) {
        if (elapsed < hours(db.settings.reminderAfterHours)) continue;
        const cr = db.creators.find((c) => c.creatorId === inv.creatorId)!;
        const ok = await send(db, deps, {
          to: cr.email,
          subject: `[${inv.inviteId}] Reminder: ${inv.campaign}`,
          body: `Hi ${cr.name},\n\nA quick reminder about our invitation for "${inv.campaign}" (INR ${fmt(inv.outstandingOffer)} for ${inv.deliverables}). Please reply if you'd like to go ahead.${sig(inv)}`,
          kind: "reminder",
          key: `${inv.inviteId}:reminder:1`, // at most one reminder, ever
          inviteId: inv.inviteId,
          campaignId: camp.campaignId,
          toCreator: true,
        });
        if (ok) {
          inv.reminderCount = 1;
          inv.lastContactedAt = iso(nowOf(db));
          setStatus(db, inv, "REMINDER_SENT");
          event(db, inv, "REMINDER_SENT", "Single reminder sent");
          reminders++;
        }
      } else if (elapsed >= hours(db.settings.noResponseAfterHours)) {
        setStatus(db, inv, "NO_RESPONSE", "No reply after reminder");
        event(db, inv, "NO_RESPONSE", "Marked NO_RESPONSE; creator not contacted again");
        noResponse++;
      }
    }
    await checkCompletion(db, deps, camp.campaignId);
  }
  return { reminders, noResponse, retried };
}

// ---------------------------------------------------------------- reporting

export async function checkCompletion(db: Db, deps: Deps, campaignId: string): Promise<boolean> {
  const camp = db.campaigns.find((c) => c.campaignId === campaignId);
  if (!camp || camp.summarySentAt) return false;
  const invs = db.invitations.filter((i) => i.campaignId === campaignId);
  if (!allFinal(invs)) return false;
  const body = formatSummary(invs);
  camp.summaryBody = body;
  const ok = await send(db, deps, {
    to: camp.managerEmails.join(", "),
    subject: SUMMARY_SUBJECT, // exact subject from the assignment
    body,
    kind: "summary",
    key: `${campaignId}:summary`,
    inviteId: null,
    campaignId,
    toCreator: false,
  });
  if (ok) {
    camp.summarySentAt = iso(nowOf(db));
    log(db, null, "SYSTEM", "SUMMARY_SENT", `Campaign ${camp.name}`);
  }
  return ok;
}

export const currentSummary = (db: Db, campaignId: string) => {
  const invs = db.invitations.filter((i) => i.campaignId === campaignId);
  return allFinal(invs) ? formatSummary(invs) : null;
};
