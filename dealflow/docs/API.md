# API

All JSON. No auth by default in test mode. Optional: `WEBHOOK_SECRET` (header `x-webhook-secret`) guards the inbound webhook; `CRON_SECRET` (`Authorization: Bearer` or `x-cron-secret`) guards the tick.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | status, persistence kind, AI source, email mode |
| POST | `/api/rosters/validate` | multipart `file` (.xlsx) or JSON `{creators:[], invitations:[]}`; 200 valid / 422 with `errors[]`; sends nothing |
| POST | `/api/campaigns` | same input; validates first. 422 + `emailsSent: 0` if invalid; 201 created; 200 `duplicate:true` if identical workbook already processed |
| GET | `/api/campaigns`, `/api/campaigns/:id` | campaign with invitations, counts, summary |
| POST | `/api/emails/webhook` | `{from, subject, text, messageId?}` inbound creator reply; deduped by messageId or content hash |
| POST | `/api/emails/simulate` | same, test mode only |
| POST/GET | `/api/workflows/tick` | process reminders / no-response / retries / summary. POST `{advanceHours}` fast-forwards the clock in test mode |
| GET | `/api/escalations` | escalation records |
| POST | `/api/escalations/:id/resolve` | `{decision, note}` |
| GET | `/api/reports/summary?campaignId=` | `{subject, body, complete, sentAt}` |
| GET/POST | `/api/settings` | timers, confidence threshold; live mode needs key + confirmation |
| POST | `/api/reset` | wipe data, test mode only |

JSON row keys use the template's column names: Creators `creator_id,name,email,niche,standard_fee,max_fee`; Invitations `invite_id,creator_id,campaign,deliverables,post_deadline,manager_email`.
