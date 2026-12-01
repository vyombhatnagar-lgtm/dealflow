# Environment variables (set in Vercel > Project > Settings > Environment Variables)

Secrets are read only on the server. Nothing here is ever sent to the browser or stored in the app database.

| Variable | Required | Purpose |
|---|---|---|
| `BLOB_READ_WRITE_TOKEN` | yes (prod) | Durable state in Vercel Blob. Added automatically when a Blob store is connected. |
| `OPENROUTER_API_KEYS` | for real AI | One key, or several separated by commas. Keys are tried in order; the key that last worked is tried first. |
| `OPENROUTER_MODELS` | optional | Comma-separated model IDs tried in order. Default: `anthropic/claude-sonnet-4.5,openai/gpt-4o-mini`. |
| `ANTHROPIC_API_KEY` | optional | Direct Claude. Used only if no OpenRouter key is set. |
| `RESEND_API_KEY` | live email | Sends real emails. Only used when the app is in live mode. |
| `DEALFLOW_MODE` | optional | `test` (default, simulated email) or `live`. |
| `WEBHOOK_SECRET` | recommended | If set, `/api/emails/webhook` requires header `x-webhook-secret`. |
| `CRON_SECRET` | recommended | If set, `/api/workflows/tick` requires `Authorization: Bearer <secret>`. |

## How AI selection works
1. `OPENROUTER_API_KEYS` set: OpenRouter is used. For each model in `OPENROUTER_MODELS`, every key is tried. 401/402/403/429/5xx or a network error moves to the next key; a rejected model (400/404) or unparseable output moves to the next model.
2. Else `ANTHROPIC_API_KEY` set: direct Claude.
3. Else a labelled keyword heuristic (test mode only).

If every key and model fails, the result is `UNCLEAR` with confidence 0, which can never confirm a fee. The AI only reads replies; fees, limits and status changes stay in deterministic code.

`GET /api/health` shows `ai`: `openrouter (N keys, M models)`, `claude` or `heuristic-test-mode`.

## Resend (live email)
1. Create an API key at resend.com/api-keys and set `RESEND_API_KEY`.
2. To email arbitrary creators, verify a sending domain in Resend and set the sender address in the app (Settings). Without a verified domain Resend only delivers to the account owner's address.
3. Set `DEALFLOW_MODE=live` only when you are ready to send real emails. Status: Resend path is implemented but not yet exercised against the live API.
4. Inbound replies: point your inbound email webhook at `/api/emails/webhook` with JSON `{from, subject, text, messageId}` (use `WEBHOOK_SECRET`). Mapping Resend's native inbound payload is not built yet.

## Storage (Neon Postgres)

When `DATABASE_URL` (or `POSTGRES_URL`) is set, DEALFLOW stores its state in Neon Postgres (`dealflow_state` plus an append-only `dealflow_audit` table, created automatically on first request). Every change runs in a transaction holding a row lock, so concurrent serverless instances cannot overwrite each other. The first run copies over anything the previous Blob/file store held. Without `DATABASE_URL` it falls back to Vercel Blob (`BLOB_READ_WRITE_TOKEN`), then to a local file. `GET /api/health` reports `persistence` and a `database` status.

## Live email (your own Gmail via Google Apps Script, no app password)

Paste `docs/apps-script.gs` into script.google.com (signed in to the sender Gmail) and deploy it as a web app.

| Variable | Value |
|---|---|
| `DEALFLOW_MODE` | `live` |
| `APPS_SCRIPT_URL` | the web-app URL from the deployment |
| `CRON_SECRET` | any long random string, identical to `TOKEN` in the script |
| `SENDER_EMAIL` | the Gmail address (shown as the sender identity) |

Outgoing mail goes through the script. Each minute the script forwards new replies to `/api/emails/webhook` and calls `/api/workflows/tick`. Recipients and fees always come from the uploaded workbook. Gmail limits a personal account to about 100 recipients per day.
