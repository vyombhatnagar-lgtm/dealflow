"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import FillSample from "./FillSample";
import ProofRun from "./ProofRun";
import { AlertTriangle, BarChart3, FileSpreadsheet, Inbox, LayoutGrid, MessagesSquare, Settings as Cog, Users } from "lucide-react";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
type View = "overview" | "campaigns" | "room" | "escalations" | "creators" | "intelligence" | "proof" | "settings";

const NAV: { id: View; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Studio Overview", icon: <LayoutGrid size={16} /> },
  { id: "campaigns", label: "Campaigns", icon: <FileSpreadsheet size={16} /> },
  { id: "room", label: "Negotiation Room", icon: <MessagesSquare size={16} /> },
  { id: "escalations", label: "Needs Your Eye", icon: <AlertTriangle size={16} /> },
  { id: "creators", label: "Creator Studio", icon: <Users size={16} /> },
  { id: "intelligence", label: "Intelligence", icon: <BarChart3 size={16} /> },
  { id: "proof", label: "Proof Run", icon: <BarChart3 size={16} /> },
  { id: "settings", label: "Settings", icon: <Cog size={16} /> },
];

const STATUS_STYLE: Record<string, string> = {
  CONFIRMED: "bg-lime text-ink",
  DECLINED: "bg-ink text-ivory",
  NO_RESPONSE: "bg-white text-ink hair-soft",
  ESCALATED: "bg-coral text-ink",
  NEGOTIATING: "bg-cobalt text-white",
  AWAITING_REPLY: "bg-white text-ink hair",
  CLARIFICATION_SENT: "bg-cobalt/20 text-ink",
  REMINDER_SENT: "bg-cobalt/20 text-ink",
  READY: "bg-white text-ink hair-soft",
};
const inr = (n: number | null | undefined) => (n == null ? "—" : `₹${n.toLocaleString("en-IN")}`);
const ago = (s: string) => new Date(s).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function Badge({ s }: { s: string }) {
  return <span className={`mono inline-block rounded-sm px-2 py-0.5 text-[11px] ${STATUS_STYLE[s] ?? "bg-white hair-soft"}`}>{s}</span>;
}
function Tile({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: string }) {
  return (
    <div className={`hair p-4 ${tone ?? "bg-white"}`}>
      <div className="mono text-[11px] uppercase tracking-wider opacity-70">{label}</div>
      <div className="display mt-2 text-3xl font-semibold">{value}</div>
      {hint && <div className="mt-1 text-xs opacity-60">{hint}</div>}
    </div>
  );
}
function Empty({ children }: { children: React.ReactNode }) {
  return <div className="hair-soft border-dashed p-8 text-center text-sm opacity-70">{children}</div>;
}

export default function Page() {
  const [view, setView] = useState<View>("overview");
  const [data, setData] = useState<Any>(null);
  const [error, setError] = useState<string | null>(null);
  const [selCampaign, setSelCampaign] = useState<string | null>(null);
  const [selInvite, setSelInvite] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setData(await r.json());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);
  const live = data?.overview?.mode === "live";
  useEffect(() => { // live mode: read replies + run timers while the dashboard is open (the Apps Script covers it when closed)
    if (!live) return;
    const t = setInterval(() => fetch("/api/workflows/tick", { method: "POST", body: "{}" }).then(refresh).catch(() => {}), 30000);
    return () => clearInterval(t);
  }, [live, refresh]);
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3500); };

  const openInvite = (id: string) => { setSelInvite(id); setView("room"); };
  const ctx = { data, refresh, say, selCampaign, setSelCampaign, selInvite, setSelInvite, openInvite };

  return (
    <div className="flex min-h-screen">
      <aside className="hair-soft hidden w-60 shrink-0 flex-col border-y-0 border-l-0 bg-ink p-5 text-ivory md:flex">
        <div className="display text-2xl font-bold tracking-tight">DEALFLOW</div>
        <div className="mono mb-8 mt-1 text-[10px] uppercase tracking-[0.2em] text-lime">The Creator Relations Studio</div>
        <nav className="flex flex-col gap-1">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => setView(n.id)}
              className={`flex items-center gap-3 rounded-sm px-3 py-2 text-left text-sm transition ${view === n.id ? "bg-lime text-ink" : "hover:bg-white/10"}`}>
              {n.icon} {n.label}
              {n.id === "escalations" && data?.overview?.openEscalations > 0 && (
                <span className="mono ml-auto rounded-sm bg-coral px-1.5 text-[11px] text-ink">{data.overview.openEscalations}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="mono mt-auto text-[11px] leading-5 opacity-70">
          {data?.settings?.mode === "live" ? "LIVE MODE: real emails" : "TEST MODE: emails simulated, nobody is contacted"}
          <br />AI: {data?.ai ?? "…"}
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-5 md:p-10">
        <div className="mb-4 flex gap-2 overflow-x-auto md:hidden">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => setView(n.id)} className={`mono whitespace-nowrap px-2 py-1 text-xs ${view === n.id ? "bg-ink text-ivory" : "hair-soft"}`}>{n.label}</button>
          ))}
        </div>
        {error && <div className="hair mb-4 bg-coral/30 p-3 text-sm">Could not load data: {error}</div>}
        {!data && !error && <div className="mono text-sm">Loading…</div>}
        {data && view === "overview" && <Overview {...ctx} setView={setView} />}
        {data && view === "campaigns" && <Campaigns {...ctx} />}
        {data && view === "room" && <Room {...ctx} />}
        {data && view === "escalations" && <Escalations {...ctx} />}
        {data && view === "creators" && <Creators {...ctx} />}
        {data && view === "intelligence" && <Intelligence {...ctx} />}
        {data && view === "proof" && <ProofRun />}
        {data && view === "settings" && <SettingsView {...ctx} />}
      </main>
      {toast && <div className="hair mono fixed bottom-5 right-5 bg-lime px-4 py-2 text-sm">{toast}</div>}
    </div>
  );
}

function Title({ kicker, title, sub }: { kicker: string; title: string; sub?: string }) {
  return (
    <header className="mb-8">
      <div className="mono text-[11px] uppercase tracking-[0.2em] text-cobalt">{kicker}</div>
      <h1 className="display mt-1 text-4xl font-bold">{title}</h1>
      {sub && <p className="mt-2 max-w-2xl text-sm opacity-70">{sub}</p>}
    </header>
  );
}

function Overview({ data, setView, setSelCampaign, refresh, say }: Any) {
  const o = data.overview;
  return (
    <>
      <Title kicker="Studio Overview" title="Every invitation, accounted for." sub="Live numbers from your workspace." /><FillSample data={data} refresh={refresh} say={say} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Campaigns" value={o.campaigns} hint={`${o.activeCampaigns} awaiting final summary`} />
        <Tile label="Invitations" value={o.invitations} />
        <Tile label="Confirmed" value={o.confirmed} tone="bg-lime" />
        <Tile label="Pending replies" value={o.pending} />
        <Tile label="Needs your eye" value={o.openEscalations} tone={o.openEscalations ? "bg-coral" : "bg-white"} hint="Escalations awaiting your decision" />
        <Tile label="No response" value={o.noResponse} />
        <Tile label="Confirmed commitments" value={inr(o.confirmedCommitment)} />
        <Tile label="Approved ceiling" value={inr(o.approvedCeiling)} hint="Sum of max fees (upper bound, not spend)" />
      </div>
      <h2 className="display mb-3 mt-10 text-xl font-semibold">Campaigns</h2>
      {data.campaigns.length === 0 ? (
        <Empty>No campaigns yet. <button className="underline" onClick={() => setView("campaigns")}>Upload a roster</button> to begin.</Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.campaigns.map((c: Any) => {
            const done = c.invitations.filter((i: Any) => ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"].includes(i.status)).length;
            return (
              <button key={c.campaignId} onClick={() => { setSelCampaign(c.campaignId); setView("campaigns"); }} className="hair bg-white p-4 text-left hover:bg-lime/30">
                <div className="display text-lg font-semibold">{c.name}</div>
                <div className="mono mt-1 text-xs opacity-60">{c.campaignId} · {c.invitations.length} invitations · {c.summarySentAt ? "summary sent" : "in progress"}</div>
                <div className="mt-3 h-2 bg-ink/10"><div className="h-2 bg-ink" style={{ width: `${(done / c.invitations.length) * 100}%` }} /></div>
                <div className="mono mt-1 text-[11px]">{done}/{c.invitations.length} resolved</div>
              </button>
            );
          })}
        </div>
      )}
      <h2 className="display mb-3 mt-10 text-xl font-semibold">Recent activity</h2>
      <div className="hair-soft divide-y divide-ink/10 bg-white">
        {data.activity.slice(0, 12).map((a: Any) => (
          <div key={a.activityId} className="flex gap-3 px-3 py-2 text-sm">
            <span className="mono w-28 shrink-0 text-xs opacity-60">{ago(a.at)}</span>
            <span className="mono w-24 shrink-0 text-xs">{a.inviteId ?? "—"}</span>
            <span className="min-w-0 truncate"><b>{a.action}</b> {a.details}</span>
          </div>
        ))}
        {data.activity.length === 0 && <div className="p-3 text-sm opacity-60">Nothing yet.</div>}
      </div>
    </>
  );
}

function Campaigns({ data, refresh, say, selCampaign, setSelCampaign, openInvite }: Any) {
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Any>(null);
  const [filter, setFilter] = useState("ALL");
  const [q, setQ] = useState("");
  const camp = data.campaigns.find((c: Any) => c.campaignId === selCampaign) ?? data.campaigns.at(-1);

  async function upload(file: File) {
    setBusy(true); setReport(null);
    const fd = new FormData(); fd.append("file", file);
    const r = await fetch("/api/campaigns", { method: "POST", body: fd });
    const j = await r.json();
    setBusy(false);
    if (r.status === 422) { setReport(j); say("Validation failed. Nothing was sent."); return; }
    if (!r.ok) { setReport({ error: j.error }); return; }
    setSelCampaign(j.campaign.campaignId);
    say(j.duplicate ? "This workbook was already processed. No emails re-sent." : `Campaign created. ${j.campaign.invitations.length} invitations sent.`);
    refresh();
  }

  const rows = camp?.invitations.filter((i: Any) => (filter === "ALL" || i.status === filter) && (`${i.inviteId} ${i.creatorName}`.toLowerCase().includes(q.toLowerCase()))) ?? [];
  return (
    <>
      <Title kicker="Campaign Workspace" title="Upload once. Hear back once." sub="The whole workbook is validated before a single email goes out. If anything is wrong, nothing is sent." />
      <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) upload(f); }}
        className="hair flex cursor-pointer flex-col items-center gap-2 border-dashed bg-white p-10 text-center hover:bg-lime/30">
        <FileSpreadsheet />
        <span className="display text-lg font-semibold">{busy ? "Processing…" : "Drop the campaign workbook (.xlsx)"}</span>
        <span className="text-xs opacity-60">Sheets: Creators, Invitations · <a className="underline" href="/Glowleaf_Input_Template.xlsx" onClick={(e) => e.stopPropagation()}>download template</a></span>
        <input type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
      </label>
      {report && (
        <div className="hair mt-4 bg-coral/30 p-4">
          {report.error ? <b>{report.error}</b> : (
            <>
              <div className="display text-lg font-semibold">Fix these {report.errors.length} problem(s), then re-upload. No emails were sent.</div>
              <ul className="mono mt-2 space-y-1 text-xs">
                {report.errors.map((e: Any, i: number) => <li key={i}>[{e.sheet}{e.row ? ` row ${e.row}` : ""}] {e.message}</li>)}
              </ul>
            </>
          )}
        </div>
      )}
      {data.campaigns.length > 1 && (
        <div className="mt-6 flex flex-wrap gap-2">
          {data.campaigns.map((c: Any) => <button key={c.campaignId} onClick={() => setSelCampaign(c.campaignId)} className={`mono px-2 py-1 text-xs ${camp?.campaignId === c.campaignId ? "bg-ink text-ivory" : "hair-soft"}`}>{c.name}</button>)}
        </div>
      )}
      {!camp ? <div className="mt-6"><Empty>No campaigns yet.</Empty></div> : (
        <section className="mt-8">
          <h2 className="display text-2xl font-semibold">{camp.name}</h2>
          <div className="mono mt-1 text-xs opacity-60">{camp.campaignId} · managers: {camp.managerEmails.join(", ")}</div>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
            {["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"].map((s) => <Tile key={s} label={s} value={camp.counts[s] ?? 0} />)}
            <Tile label="Committed" value={inr(camp.confirmedCommitment)} hint={`ceiling ${inr(camp.approvedCeiling)}`} />
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search invitation or creator" className="hair-soft bg-white px-3 py-2 text-sm" />
            <select value={filter} onChange={(e) => setFilter(e.target.value)} className="hair-soft bg-white px-3 py-2 text-sm">
              <option>ALL</option>{Object.keys(STATUS_STYLE).map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="hair-soft mt-3 overflow-x-auto bg-white">
            <table className="w-full text-sm">
              <thead className="mono bg-ink text-left text-[11px] uppercase text-ivory"><tr>{["Invite", "Creator", "Status", "Standard", "Max", "Requested", "Agreed"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((i: Any) => (
                  <tr key={i.inviteId} onClick={() => openInvite(i.inviteId)} className="cursor-pointer border-t border-ink/10 hover:bg-lime/30">
                    <td className="mono px-3 py-2">{i.inviteId}</td><td className="px-3 py-2">{i.creatorName}</td><td className="px-3 py-2"><Badge s={i.status} /></td>
                    <td className="mono px-3 py-2">{inr(i.standardFee)}</td><td className="mono px-3 py-2">{inr(i.maxFee)}</td>
                    <td className="mono px-3 py-2">{inr(i.requestedFee)}</td><td className="mono px-3 py-2">{inr(i.agreedFee)}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={7} className="p-4 text-center opacity-60">No invitations match.</td></tr>}
              </tbody>
            </table>
          </div>
          <h3 className="display mb-2 mt-8 text-lg font-semibold">Final summary</h3>
          {camp.summary ? (
            <div className="hair bg-white p-4">
              <div className="mono text-xs opacity-60">Subject: Creator outreach summary · {camp.summarySentAt ? `sent ${ago(camp.summarySentAt)}` : "not yet sent"}</div>
              <pre className="mono mt-2 text-sm">{camp.summary}</pre>
            </div>
          ) : <Empty>Summary is sent once every invitation has a final outcome.</Empty>}
        </section>
      )}
    </>
  );
}

const SAMPLES = [
  ["Accept", "Yes, I accept the offer."],
  ["Ask 12,000", "Could you do 12000 instead?"],
  ["Ask 20,000", "My audience is big and I have other offers. I charge 20000."],
  ["Accept counter", "OK, I accept 14000."],
  ["Exclusivity", "I'd need exclusivity for 6 months."],
  ["Ad reuse", "I'm fine with the fee if you can reuse my content in ads, but I'd want to discuss it."],
  ["Unclear", "Hmm, tell me more."],
  ["Decline", "Not interested, thanks."],
  ["Opt out", "Please stop emailing me."],
];

function Room({ data, refresh, say, selInvite, setSelInvite }: Any) {
  const all = data.campaigns.flatMap((c: Any) => c.invitations);
  const inv = all.find((i: Any) => i.inviteId === selInvite) ?? all[0];
  const [text, setText] = useState("");
  if (!inv) return <><Title kicker="Negotiation Room" title="Nothing to negotiate yet." /><Empty>Upload a campaign workbook first.</Empty></>;
  const creator = data.creators.find((c: Any) => c.creatorId === inv.creatorId);
  const thread = data.emails.filter((e: Any) => e.inviteId === inv.inviteId).slice().reverse();
  const events = data.events.filter((e: Any) => e.inviteId === inv.inviteId);
  const last = [...events].reverse().find((e: Any) => e.interpretation);
  const esc = data.escalations.find((e: Any) => e.inviteId === inv.inviteId);
  const nextAction: Record<string, string> = {
    AWAITING_REPLY: "Waiting for the creator. One reminder goes out automatically if there is no reply.",
    NEGOTIATING: `Waiting for the creator to explicitly accept ${inr(inv.outstandingOffer)}.`,
    CLARIFICATION_SENT: "One clarification sent. A second unclear reply closes the invitation as DECLINED.",
    REMINDER_SENT: "Reminder sent. No further contact; NO_RESPONSE if nothing arrives.",
    CONFIRMED: "Done. Deal confirmed.", DECLINED: "Closed. Creator will not be contacted again.", NO_RESPONSE: "Closed. Creator will not be contacted again.",
    ESCALATED: inv.humanThread ? "You are talking to the creator. Their replies come back here and to your inbox. Reply again, or confirm the deal when they accept." : "Needs your decision. Reply to the creator below, or confirm / decline the deal.", READY: "Outbound email pending.",
  };
  const [mText, setMText] = useState("");
  const [mFee, setMFee] = useState("");
  async function manager(body: Record<string, unknown>, ok: string) {
    const r = await fetch(`/api/invitations/${inv.inviteId}/manager`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    say(r.ok ? ok : j.error ?? "Failed");
    if (r.ok) { setMText(""); setMFee(""); }
    refresh();
  }
  async function simulate(t: string) {
    if (!creator || !t.trim()) return;
    const r = await fetch("/api/emails/simulate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ from: creator.email, subject: `Re: [${inv.inviteId}] Collaboration invitation`, text: t }) });
    const j = await r.json();
    if (!r.ok) say(j.error ?? "Failed"); else say(`Reply processed. Now ${j.status ?? "unmatched"}.`);
    setText(""); refresh();
  }
  return (
    <>
      <Title kicker="Negotiation Room" title={`${inv.inviteId} · ${creator?.name ?? inv.creatorId}`} sub={`${inv.campaign} · ${inv.deliverables} · due ${inv.postDeadline}`} />
      <select value={inv.inviteId} onChange={(e) => setSelInvite(e.target.value)} className="hair-soft mb-6 bg-white px-3 py-2 text-sm">
        {all.map((i: Any) => <option key={i.inviteId} value={i.inviteId}>{i.inviteId} · {i.creatorName} · {i.status}</option>)}
      </select>
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-2">
          <div className="hair bg-white p-4">
            <div className="flex items-center justify-between"><span className="mono text-[11px] uppercase opacity-60">Fee panel</span><Badge s={inv.status} /></div>
            <dl className="mono mt-3 grid grid-cols-2 gap-y-2 text-sm">
              <dt>Standard fee</dt><dd className="text-right">{inr(inv.standardFee)}</dd>
              <dt>Approved maximum</dt><dd className="text-right">{inr(inv.maxFee)}</dd>
              <dt>Creator requested</dt><dd className="text-right">{inr(inv.requestedFee)}</dd>
              <dt>Counteroffer</dt><dd className="text-right">{inr(inv.counterofferFee)}</dd>
              <dt>On the table now</dt><dd className="text-right">{inr(inv.outstandingOffer)}</dd>
              <dt className="font-semibold">Final agreed</dt><dd className="text-right font-semibold">{inr(inv.agreedFee)}</dd>
            </dl>
            <div className="mono mt-3 text-[11px] opacity-60">Reminders {inv.reminderCount}/1 · Clarifications {inv.clarificationCount}/1 · Counters {inv.counterCount}/1</div>
          </div>
          <div className="hair bg-white p-4">
            <div className="mono text-[11px] uppercase opacity-60">Next action</div>
            <p className="mt-2 text-sm">{nextAction[inv.status]}</p>
            {inv.note && <p className="mono mt-2 text-xs opacity-60">Note: {inv.note}</p>}
          </div>
          <div className="hair bg-white p-4">
            <div className="mono text-[11px] uppercase opacity-60">Latest AI interpretation</div>
            {last ? (
              <div className="mt-2 text-sm">
                <div><b>{last.interpretation.intent}</b> · requested {inr(last.interpretation.requested_fee)} · explicit acceptance: {String(last.interpretation.explicit_acceptance)}</div>
                <div className="mt-2 h-2 bg-ink/10"><div className="h-2 bg-cobalt" style={{ width: `${last.interpretation.confidence * 100}%` }} /></div>
                <div className="mono mt-1 text-[11px]">confidence {last.interpretation.confidence} · source {last.interpretation.source}</div>
                <p className="mt-2 opacity-70">{last.interpretation.reasoning_summary}</p>
                <p className="mono mt-2 text-xs">Decision (rules, not AI): {last.systemDecision}</p>
              </div>
            ) : <p className="mt-2 text-sm opacity-60">No creator reply yet.</p>}
            {esc && <p className="hair mt-3 bg-coral/30 p-2 text-xs">Escalated: {esc.reason}</p>}
          </div>
          {inv.status === "ESCALATED" && (
            <div className="hair bg-coral/20 p-4">
              <div className="mono text-[11px] uppercase">You take over · reply to {creator?.name}</div>
              <textarea value={mText} onChange={(e) => setMText(e.target.value)} rows={4} placeholder="Type your message to the creator…" className="hair-soft mt-2 w-full bg-white p-2 text-sm" />
              <button onClick={() => manager({ action: "reply", text: mText }, "Reply sent to the creator.")} disabled={!mText.trim()} className="mono mt-2 bg-ink px-3 py-2 text-xs text-ivory disabled:opacity-40">Send reply</button>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink/20 pt-3">
                <input value={mFee} onChange={(e) => setMFee(e.target.value.replace(/[^0-9]/g, ""))} placeholder="Agreed fee (INR)" className="hair-soft w-40 bg-white px-2 py-1 text-sm" />
                <button onClick={() => manager({ action: "confirm", fee: Number(mFee) }, "Deal confirmed.")} disabled={!mFee} className="mono bg-cobalt px-3 py-2 text-xs text-ivory disabled:opacity-40">Deal agreed: confirm</button>
                <button onClick={() => manager({ action: "decline" }, "Closed as declined.")} className="mono hair-soft px-3 py-2 text-xs">Close as declined</button>
              </div>
            </div>
          )}
          {data.settings.mode === "test" && (
            <div className="hair bg-lime/40 p-4">
              <div className="mono text-[11px] uppercase">Test mode · simulate creator reply</div>
              <div className="mt-2 flex flex-wrap gap-1">
                {SAMPLES.map(([l, t]) => <button key={l} onClick={() => setText(t)} className="hair-soft bg-white px-2 py-1 text-xs">{l}</button>)}
              </div>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Type the creator's reply…" className="hair-soft mt-2 w-full bg-white p-2 text-sm" />
              <button onClick={() => simulate(text)} className="mono mt-2 bg-ink px-3 py-2 text-xs text-ivory">Send as {creator?.name}</button>
            </div>
          )}
        </div>
        <div className="lg:col-span-3">
          <div className="mono mb-2 text-[11px] uppercase opacity-60">Conversation timeline</div>
          <div className="space-y-3">
            {thread.map((m: Any) => (
              <div key={m.emailId} className={`hair-soft p-3 ${m.direction === "OUT" ? "bg-white" : "ml-8 bg-cobalt/10"}`}>
                <div className="mono flex flex-wrap justify-between gap-2 text-[11px] opacity-60">
                  <span>{m.direction === "OUT" ? `→ ${m.recipient}` : `← ${m.sender}`} · {m.kind}</span>
                  <span>{ago(m.at)} · {m.deliveryStatus}</span>
                </div>
                <div className="mt-1 text-sm font-semibold">{m.subject}</div>
                <pre className="mt-1 whitespace-pre-wrap text-sm font-sans opacity-80">{m.body}</pre>
              </div>
            ))}
            {thread.length === 0 && <Empty>No messages yet.</Empty>}
          </div>
        </div>
      </div>
    </>
  );
}

function Escalations({ data, refresh, say, openInvite }: Any) {
  const [note, setNote] = useState<Record<string, string>>({});
  async function resolve(id: string, decision: string) {
    const r = await fetch(`/api/escalations/${id}/resolve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, note: note[id] ?? "" }) });
    say(r.ok ? "Decision recorded." : "Failed to record."); refresh();
  }
  return (
    <>
      <Title kicker="Needs Your Eye" title="Decisions only you can make." sub="Exclusivity or ad-reuse requests the brief doesn't cover. The system has not accepted or declined any of them." />
      <div className="space-y-4">
        {data.escalations.map((e: Any) => (
          <div key={e.escalationId} className="hair bg-white p-4">
            <div className="flex items-center justify-between">
              <button onClick={() => openInvite(e.inviteId)} className="display text-lg font-semibold underline">{e.inviteId}</button>
              <span className="mono text-xs">{e.resolution ? `Resolved: ${e.resolution.decision}` : "Open"} · manager email {e.notifiedAt ? "sent" : "NOT sent"}</span>
            </div>
            <p className="mt-2 text-sm"><b>Why:</b> {e.reason}</p>
            <blockquote className="hair-soft mt-2 bg-ivory p-3 text-sm italic">“{e.creatorMessage}”</blockquote>
            <p className="mt-2 text-sm"><b>AI interpretation:</b> {e.aiInterpretation}</p>
            <p className="mt-1 text-sm"><b>Recommended:</b> {e.recommendedAction}</p>
            {!e.resolution && (
              <div className="mt-3 flex flex-wrap gap-2">
                <input value={note[e.escalationId] ?? ""} onChange={(ev) => setNote({ ...note, [e.escalationId]: ev.target.value })} placeholder="Note (optional)" className="hair-soft min-w-48 flex-1 bg-white px-2 py-1 text-sm" />
                {["Approved", "Rejected", "Will handle personally"].map((d) => <button key={d} onClick={() => resolve(e.escalationId, d)} className="mono bg-ink px-3 py-1 text-xs text-ivory">{d}</button>)}
              </div>
            )}
          </div>
        ))}
        {data.escalations.length === 0 && <Empty><Inbox className="mx-auto mb-2" />No escalations.</Empty>}
      </div>
    </>
  );
}

function Creators({ data }: Any) {
  const sup = new Set(data.suppression.map((s: Any) => s.email));
  return (
    <>
      <Title kicker="Creator Studio" title="The roster." sub="Creators imported from your workbooks. No performance history is shown because none has been recorded." />
      {data.creators.length === 0 ? <Empty>No creators yet.</Empty> : (
        <div className="hair-soft overflow-x-auto bg-white">
          <table className="w-full text-sm">
            <thead className="mono bg-ink text-left text-[11px] uppercase text-ivory"><tr>{["ID", "Name", "Email", "Niche", "Standard", "Max", "Email status"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
            <tbody>
              {data.creators.map((c: Any) => (
                <tr key={c.creatorId} className="border-t border-ink/10">
                  <td className="mono px-3 py-2">{c.creatorId}</td><td className="px-3 py-2">{c.name}</td><td className="mono px-3 py-2">{c.email}</td><td className="px-3 py-2">{c.niche}</td>
                  <td className="mono px-3 py-2">{inr(c.standardFee)}</td><td className="mono px-3 py-2">{inr(c.maxFee)}</td>
                  <td className="px-3 py-2">{sup.has(c.email.toLowerCase()) ? <Badge s="DECLINED" /> : "Contactable"}{sup.has(c.email.toLowerCase()) && <span className="mono ml-2 text-xs">suppressed</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Intelligence({ data }: Any) {
  const invs = useMemo(() => data.campaigns.flatMap((c: Any) => c.invitations), [data]);
  const done = invs.filter((i: Any) => ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"].includes(i.status));
  const rate = (s: string) => (done.length ? `${Math.round((done.filter((i: Any) => i.status === s).length / done.length) * 100)}%` : "—");
  const conf = invs.filter((i: Any) => i.status === "CONFIRMED");
  const avgStd = conf.length ? conf.reduce((s: number, i: Any) => s + i.standardFee, 0) / conf.length : null;
  const avgAgreed = conf.length ? conf.reduce((s: number, i: Any) => s + i.agreedFee, 0) / conf.length : null;
  return (
    <>
      <Title kicker="Intelligence" title="What actually happened." sub="Measured only from invitations in this workspace. No forecasts, no benchmarks. Small samples mean noisy rates." />
      {done.length === 0 ? <Empty>No resolved invitations yet.</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Confirmation rate" value={rate("CONFIRMED")} hint={`of ${done.length} resolved`} />
            <Tile label="Decline rate" value={rate("DECLINED")} />
            <Tile label="Escalation rate" value={rate("ESCALATED")} />
            <Tile label="No-response rate" value={rate("NO_RESPONSE")} />
          </div>
          <h2 className="display mb-3 mt-8 text-xl font-semibold">Standard vs agreed fee (confirmed deals)</h2>
          {conf.length === 0 ? <Empty>No confirmed deals yet.</Empty> : (
            <div className="hair bg-white p-4">
              <div className="mono text-xs">Average standard {inr(Math.round(avgStd!))} · average agreed {inr(Math.round(avgAgreed!))}</div>
              <div className="mt-4 space-y-2">
                {conf.map((i: Any) => (
                  <div key={i.inviteId} className="mono text-xs">
                    <div>{i.inviteId} · {i.creatorName}</div>
                    <div className="relative mt-1 h-3 bg-ink/10">
                      <div className="absolute h-3 bg-ink/30" style={{ width: `${(i.standardFee / i.maxFee) * 100}%` }} />
                      <div className="absolute h-3 border-r-2 border-cobalt bg-lime/70" style={{ width: `${(i.agreedFee / i.maxFee) * 100}%`, opacity: 0.8 }} />
                    </div>
                    <div className="opacity-60">standard {inr(i.standardFee)} · agreed {inr(i.agreedFee)} · max {inr(i.maxFee)} (bar = % of max)</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

function SettingsView({ data, refresh, say }: Any) {
  const s = data.settings;
  const [rem, setRem] = useState(String(s.reminderAfterHours));
  const [nr, setNr] = useState(String(s.noResponseAfterHours));
  const [hrs, setHrs] = useState("25");
  async function post(url: string, body: Any, msg: string) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    say(r.ok ? msg : j.error ?? "Failed"); refresh(); return j;
  }
  return (
    <>
      <Title kicker="Settings" title="Rules and plumbing." />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="hair bg-white p-4">
          <div className="mono text-[11px] uppercase opacity-60">Timing (assumption: brief does not define it)</div>
          <label className="mt-3 block text-sm">Hours before the single reminder<input value={rem} onChange={(e) => setRem(e.target.value)} className="hair-soft ml-2 w-20 px-2 py-1" /></label>
          <label className="mt-2 block text-sm">Hours after reminder before NO_RESPONSE<input value={nr} onChange={(e) => setNr(e.target.value)} className="hair-soft ml-2 w-20 px-2 py-1" /></label>
          <button onClick={() => post("/api/settings", { reminderAfterHours: Number(rem), noResponseAfterHours: Number(nr) }, "Timing saved.")} className="mono mt-3 bg-ink px-3 py-2 text-xs text-ivory">Save</button>
        </div>
        <div className="hair bg-white p-4">
          <div className="mono text-[11px] uppercase opacity-60">Integrations</div>
          <ul className="mt-3 space-y-1 text-sm">
            <li>Email mode: <b>{s.mode.toUpperCase()}</b> {s.mode === "test" && "(simulated, nobody is contacted)"}</li>
            <li>AI interpreter: <b>{data.ai}</b> {data.ai !== "claude" && "(keyword fallback; set ANTHROPIC_API_KEY for Claude)"}</li>
            <li>Sender identity: <span className="mono">{s.senderEmail}</span></li>
            <li>Minimum AI confidence to confirm: {s.minConfidence}</li>
          </ul>
          <p className="mono mt-3 text-xs opacity-60">Live mode requires the RESEND_API_KEY and DEALFLOW_MODE=live environment variables plus explicit confirmation. It is not switchable from this screen.</p>
        </div>
        <div className="hair bg-white p-4">
          <div className="mono text-[11px] uppercase opacity-60">Suppression list ({data.suppression.length})</div>
          {data.suppression.length === 0 ? <p className="mt-2 text-sm opacity-60">Empty.</p> : data.suppression.map((x: Any) => <div key={x.email} className="mono mt-2 text-xs">{x.email} · {x.reason} · {ago(x.at)}</div>)}
        </div>
        {s.mode === "test" && (
          <div className="hair bg-lime/40 p-4">
            <div className="mono text-[11px] uppercase">Test controls</div>
            <p className="mt-2 text-sm">Fast-forward the clock to trigger reminders and no-response handling. Offset now: {data.overview.clockOffsetHours}h.</p>
            <input value={hrs} onChange={(e) => setHrs(e.target.value)} className="hair-soft mr-2 mt-2 w-20 bg-white px-2 py-1" />
            <button onClick={() => post("/api/workflows/tick", { advanceHours: Number(hrs) }, "Clock advanced and timers processed.")} className="mono bg-ink px-3 py-2 text-xs text-ivory">Advance and run timers</button>
            <div className="mt-4">
              <button onClick={() => { if (confirm("Delete ALL data in this workspace?")) post("/api/reset", {}, "Workspace reset."); }} className="mono bg-coral px-3 py-2 text-xs">Reset all data</button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
