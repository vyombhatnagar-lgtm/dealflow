# Requirements register

Source key: **A** = explicit in the assignment PDF, **I** = inferred, **P** = proposed enhancement.
Status reflects what was actually built and run in this repository.

| ID | Src | Requirement | Component | Test | Status |
|---|---|---|---|---|---|
| R01 | A | Upload one workbook (Creators + Invitations sheets) | Intake / `readWorkbook` | T00, T01 | Done |
| R02 | A | Incomplete/nonsensical file: tell manager clearly, send nothing | `validateWorkbook`, `POST /api/campaigns` 422 | T02-T08, smoke | Done |
| R03 | A | Missing sheet, unknown creator, no creator email, no manager email are errors | Validation | T02-T06 | Done |
| R04 | A | Initial offer = creator's standard fee | `createCampaign` | outreach test | Done |
| R05 | A | Ask > standard and <= max: may agree | `decideFee` | T10 | Done |
| R06 | A | Ask > max: counter once at max, never above, then polite no | `decideFee` | T11-T14 | Done |
| R07 | A | Deal exists only on explicit yes to a specific fee | `canConfirm` | T09, T10, T24 | Done |
| R08 | A | Exclusivity / ad reuse not in brief: neither accept nor reject, escalate | `decide` + escalation | T20, T21 | Done |
| R09 | A | Unclear reply: clarify once, then treat as no | `clarify` | T15, T16 | Done |
| R10 | A | No reply: one reminder, then NO_RESPONSE, never contacted again | `tick` | T17, T18 | Done |
| R11 | A | Opt-out: never emailed again | suppression in `send` | T19 | Done |
| R12 | A | Escalation email subject `ESCALATION [INV-004]`, separate per invitation | `notifyEscalation` | T20 | Done |
| R13 | A | One summary, subject `Creator outreach summary`, line format `INV-001 \| CONFIRMED \| 12000` | `formatSummary` | T26, T27, T30 | Done |
| R14 | A | Every email subject starts with `[INV-xxx]` | creator emails | outreach test | Done (see conflict C1) |
| R15 | I | Idempotent upload, inbound dedupe, one-send-per-key | `send`, `handleInbound` | T22, T23 | Done |
| R16 | I | Provider failure retried, never double-sent | `tick` | T25 | Done |
| R17 | I | Claude interprets replies; rules decide; bad AI output never confirms | `interpret.ts` | T24 | Done (Claude path NOT exercised, no API key) |
| R18 | I | Persistence across serverless instances | `store.ts` | none | Supabase adapter written, NOT verified |
| R19 | A | Summary within two hours of upload | cron `tick` | none | Depends on reply timing; cron interval must be configured |
| R20 | P | Creator Studio, Intelligence (measured data only) | UI | none (manual) | Done, minimal |
| R21 | P | Automation Lab, fee simulator, forecasting, multi-tenant, billing | n/a | n/a | NOT built |
