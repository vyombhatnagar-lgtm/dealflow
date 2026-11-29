# Assumptions, conflicts and risks

## Conflicts in the brief
- **C1 Subject lines.** The PDF says every email subject starts with `[INV-001]`, yet escalations must read `ESCALATION [INV-004]` and the summary must read `Creator outreach summary`. Implemented literally: creator emails start `[INV-xxx]`; escalation and summary use the exact strings given. If the grader expects `[INV-004] ESCALATION`, change one line in `src/core/engine.ts` (`notifyEscalation`).

## Assumptions needing confirmation
- **A1 Opt-out is reported as DECLINED** (only four statuses exist). A creator already on the suppression list is also reported DECLINED and not contacted.
- **A2 Reminder timing** is not defined in the brief. Default 24h to reminder, then 24h to NO_RESPONSE; editable in Settings.
- **A3 Creator asks for LESS than standard** (or equal): the standard fee is restated and must be explicitly accepted.
- **A4 A question or anything non-committal** (QUESTION, UNCLEAR, low confidence, invalid AI output) is treated as unclear: one clarification, then DECLINED.
- **A5 Silence after a clarification** follows the reminder path to NO_RESPONSE.
- **A6 One upload = one campaign record**, even if the Invitations sheet holds several campaign names. One summary email covers the whole upload, addressed to every distinct manager email.
- **A7 Escalation resolution by the manager** is stored separately and does not change the summary status (stays ESCALATED).
- **A8 Persistent delivery failure** (3 failed initial sends) escalates to the manager.
- **A9 Exclusivity/ad-reuse keyword backstop** can only add flags. It may over-escalate (e.g. a creator mentioning "ads" in passing); that is the safe direction.

## Not verified / not built
- Claude interpretation has never run (no API key in this session). Without a key the app uses a labelled keyword interpreter that is much weaker than Claude. Do not present test-mode results as evidence of Claude's accuracy.
- Live email (Resend) has never sent anything. Inbound email requires configuring a Resend inbound route that posts to `/api/emails/webhook`; this is not set up, and the webhook has only shared-secret auth, not Resend signature verification.
- The official grader's input/output contract and the assessment rubric were not supplied. Only the PDF and the Excel template were. The evaluator-facing API is therefore a documented guess (`POST /api/campaigns` accepts the template's file or JSON).
- Persistence: file storage locally; on Vercel without Supabase env vars the file lives in `/tmp` and is lost between instances/cold starts. State is one JSON document guarded by an in-process queue, so concurrent serverless instances can overwrite each other. Acceptable for a demo, not for production.
- Reminders require something to call `/api/workflows/tick`. Vercel Hobby cron runs at most daily, which is too coarse for a 24h reminder window to feel exact.
- Not built: Automation Lab, fee simulator, forecasting, auth/roles, Resend signature verification, Supabase normalised tables (schema.sql holds only the state document).
- `max_fee` column is named as in the template; the prompt called it `maximum_approved_fee` (aliased).
