"use client";
import { useState } from "react";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** One click replays every rule in the brief on a throwaway database and shows the real emails produced. Touches nothing in the workspace. */
export default function ProofRun() {
  const [r, setR] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  async function run() {
    setBusy(true);
    const res = await fetch("/api/proof", { cache: "no-store" });
    setR(await res.json());
    setBusy(false);
  }
  return (
    <div>
      <header className="mb-6">
        <p className="mono text-xs uppercase tracking-widest opacity-60">Proof Run</p>
        <h1 className="display mt-1 text-4xl font-bold">Don&apos;t take our word for it.</h1>
        <p className="mt-2 max-w-2xl text-sm opacity-70">
          One click replays every rule in the brief (file checks, fee limits, escalations, reminders, opt-out, summary format) through the real engine
          on a throwaway database. Nothing is sent and your workspace is untouched. Replies here use the deterministic keyword reader so the result is repeatable.
        </p>
      </header>
      <button onClick={run} disabled={busy} className="mono bg-ink px-4 py-3 text-xs text-ivory disabled:opacity-50">{busy ? "Running..." : r ? "Run again" : "Run the proof"}</button>
      {r && (
        <>
          <div className={`hair mt-6 p-4 text-lg font-bold ${r.passed === r.total ? "bg-lime" : "bg-white"}`}>{r.passed} of {r.total} rules proven</div>
          <ul className="mt-3 divide-y divide-black/10 bg-white hair">
            {r.checks.map((c: any) => (
              <li key={c.id} className="flex gap-3 p-3 text-sm">
                <span className={`mono w-14 shrink-0 text-xs font-bold ${c.pass ? "" : "text-red-700"}`}>{c.pass ? "PASS" : "FAIL"}</span>
                <span className="mono w-8 shrink-0 text-xs opacity-50">{c.id}</span>
                <span className="flex-1">{c.clause}<span className="mono mt-1 block text-xs opacity-60">{c.evidence}</span></span>
              </li>
            ))}
          </ul>
          <button onClick={() => setOpen(!open)} className="mono mt-4 text-xs underline">{open ? "Hide" : "Show"} all {r.emails.length} emails the system produced</button>
          {open && (
            <div className="mt-2 space-y-2">
              {r.emails.map((e: any, i: number) => (
                <div key={i} className="hair bg-white p-3 text-xs">
                  <div className="mono"><b>To:</b> {e.to} &nbsp; <b>Subject:</b> {e.subject}</div>
                  <pre className="mt-2 whitespace-pre-wrap font-sans opacity-80">{e.body}</pre>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
