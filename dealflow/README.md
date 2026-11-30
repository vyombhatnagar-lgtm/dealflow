# DEALFLOW: The Creator Relations Studio

Glowleaf creator-outreach automation for the MESA Term 2 mid-term. A brand manager uploads one Excel workbook; DEALFLOW validates it, emails every creator, interprets replies, negotiates fees inside hard limits, escalates what needs a human, and sends one summary.

**Live:** https://dealflow-one-pi.vercel.app  |  **Proof Run (every brief rule, one click):** open the "Proof Run" tab in the app, or `GET /api/proof`  |  **Health:** `/api/health`

**Principle:** the AI only *reads* replies (intent, fee, acceptance, exclusivity, opt-out). Every commercial decision, status change, reminder limit, suppression check and the summary format is deterministic TypeScript in `src/core`. If the AI fails or returns garbage, the result is a safe "unclear", which can never confirm a fee.

## For an evaluator: 60 seconds
1. Open the live link, go to **Proof Run**, press **Run the proof**. 19 rules from the brief replay through the real engine on a throwaway database (nothing is sent, your data is untouched) with the emails shown.
2. On **Studio Overview** press **Fill sample data** for a 12-creator mid-flight campaign, or upload `Glowleaf_Input_Template.xlsx` under **Campaigns**.
3. In **Negotiation Room** reply as a creator (free text) and watch the fee guard, escalation and the `ESCALATION [INV-xxx]` / `Creator outreach summary` emails.

## Stack
Next.js 16 (App Router), React 19, TypeScript, Tailwind v4, ExcelJS, Zod, Vitest. Storage: **Neon Postgres** (row-locked transactions plus an audit table), falling back to Vercel Blob, then a local file. AI: OpenRouter (multiple keys and models, rotated on failure), then direct Anthropic, then a labelled keyword reader. Email: Resend in live mode; simulated in test mode (default).

## Run
```bash
npm install
npm run dev          # http://localhost:3000, test mode, nobody is emailed
npm test             # unit and scenario tests
```
Environment variables: see `docs/ENVIRONMENT.md` and `.env.example`.

## Structure
- `src/core/validation.ts` atomic pre-flight validation and Excel parsing (template sheet/column names)
- `src/core/fee.ts` fee policy (standard / max / requested), explicit-acceptance guard
- `src/core/state.ts` permitted state transitions
- `src/core/engine.ts` outreach, inbound handling, clarification, reminders, escalation, summary
- `src/core/interpret.ts`, `openrouter.ts` AI interpreters, Zod schema, safe fallback, keyword backstops
- `src/server/store.ts`, `neon.ts` persistence; `proof.ts` the Proof Run; `sample.ts` the sample campaign
- `src/app/api/*` routes; `src/app/page.tsx` UI
- `docs/` requirements register, assumptions and risks, API, environment, demo script

## Honest status
Built and tested: validation, outreach, negotiation, clarification, reminder, opt-out, escalation, summary, UI, API, durable storage.
Not verified end to end: live Resend sending (needs a verified sending domain), Resend's native inbound payload (the webhook takes `{from, subject, text, messageId}`), and a scheduler: reminders and no-response run on `/api/workflows/tick`, which Vercel Hobby can only cron once a day. See `docs/ASSUMPTIONS_AND_RISKS.md`.
