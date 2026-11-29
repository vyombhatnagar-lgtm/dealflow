"use client";
import { useState } from "react";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Test-mode helper: fills the empty workspace with a clearly labelled SAMPLE campaign (runs through the real engine). */
export default function FillSample({ data, refresh, say }: { data: any; refresh: () => void; say: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  if (data.overview.mode !== "test") return null;
  const hasSample = data.campaigns.some((c: any) => String(c.name).startsWith("SAMPLE"));
  async function fill() {
    setBusy(true);
    const r = await fetch("/api/sample", { method: "POST" });
    const j = await r.json().catch(() => ({}));
    say(r.ok ? (j.loaded ? "Sample data loaded." : j.reason) : j.error ?? "Failed");
    setBusy(false);
    refresh();
  }
  if (hasSample)
    return <div className="hair mb-4 bg-lime/40 p-3 text-sm">This workspace includes SAMPLE data (labelled, example.com addresses). Clear it with Settings, Reset all data.</div>;
  return (
    <div className="hair mb-4 flex items-center justify-between gap-3 bg-lime/40 p-3 text-sm">
      <span>Looks empty? Fill the workspace with a labelled sample campaign (12 creators, real rules, simulated replies).</span>
      <button disabled={busy} onClick={fill} className="mono shrink-0 bg-ink px-3 py-2 text-xs text-ivory disabled:opacity-50">{busy ? "Filling..." : "Fill sample data"}</button>
    </div>
  );
}
