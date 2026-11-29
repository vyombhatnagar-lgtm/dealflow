# DEALFLOW: The Creator Relations Studio

Glowleaf creator-outreach automation for the MESA Term 2 mid-term. A brand manager uploads one Excel workbook; DEALFLOW validates it, emails every creator, interprets replies, negotiates fees inside hard limits, escalates what needs a human, and sends one summary.

**Principle:** Claude only *reads* replies (intent, fee, acceptance, exclusivity, opt-out). Every commercial decision, status change, reminder limit, suppression check and the summary format is deterministic TypeScript in `src/core`.

## Run
```bash
npm install
npm run dev          # http://localhost:3000, test mode, nobody is emailed
npm test             # 42 tests
```
Env (see `.env.example`): `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `DEALFLOW_MODE=live` (opt-in), `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`, `WEBHOOK_SECRET`, `CRON_SECRET`.

## Structure
- `src/core/validation.ts` atomic pre-flight validation + ExcelJS parsing (template sheet/column names)
- `src/core/fee.ts` fee policy (S/M/R), explicit-acceptance guard
- `src/core/state.ts` permitted state transitions
- `src/core/engine.ts` outreach, inbound handling, clarification, reminders, escalation, summary
- `src/core/interpret.ts` Claude interpreter, Zod schema, safe fallback, keyword backstops
- `src/server/store.ts` persistence (file or Supabase)
- `src/app/api/*` routes; `src/app/page.tsx` UI
- `docs/` requirements register, assumptions and risks, API

## Status: read `docs/ASSUMPTIONS_AND_RISKS.md` first
Built and tested: validation, outreach, negotiation, clarification, reminder, opt-out, escalation, summary, UI, API.
**Not yet verified:** Claude interpretation, live Resend email and inbound routing, Supabase persistence, deployment.
