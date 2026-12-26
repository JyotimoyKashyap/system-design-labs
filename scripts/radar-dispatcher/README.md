# Engineering Radar — Cloudflare Worker Dispatcher

Dispatches `.github/workflows/engineering-radar.yml` via GitHub's `workflow_dispatch` API at `01:23 UTC` (`06:53 IST`), bypassing GitHub Actions' ~6-hour `schedule` queue delay. Uses **Cloudflare Workflows** (free tier, zero database) for durable retries with **exponential backoff + equal jitter** and sends a consolidated **DLQ failure alert email** (via Resend) if all 3 attempts fail.

## Retry & Backoff Flow

1. **Pre-check:** Reads `apps/web/src/data/radar.json` via GitHub API. If today's IST edition already exists, exits cleanly (`$0`, zero dispatch).
2. **Idempotency:** Uses a deterministic Workflow instance ID (`radar-dispatch-YYYY-MM-DD`) so rare duplicate Cloudflare Cron Trigger fires are safely deduplicated.
3. **In-job retries (GitHub Actions / `fetch-engineering-news.mjs`):** Up to 4 Gemini attempts (`maxRetries: 3`) with exponential backoff + equal jitter (`7.5–15s`, `15–30s`, `30–60s`, capped at `90s` and honoring `Retry-After`).
4. **Cross-run retries (Cloudflare Workflow):** Up to **3** dispatched runs with durable sleep + equal jitter:
   - Attempt 1 fails → waits **15–30 min**
   - Attempt 2 fails → waits **30–60 min**
   - Attempt 3 fails → sends a **DLQ failure alert email** via Resend with links to every failed run.

> **Tip:** Attempts 1–2 pass `notify_on_failure: false` so GitHub Actions stays quiet while the Worker retries. Manual runs and the fallback GitHub cron keep `notify_on_failure: true`.

## One-Time Setup & Deploy

### 1. Create Secrets
1. **GitHub fine-grained PAT** (`GITHUB_TOKEN`):
   - Scoped to `JyotimoyKashyap/system-design-labs` only
   - Permissions: **Actions → Read and write**, **Contents → Read-only**
2. **Resend API key** (`RESEND_API_KEY`):
   - Free tier allows 100 emails/day (3,000/mo). Without a custom verified domain, keep `ALERT_EMAIL_FROM = "Engineering Radar <onboarding@resend.dev>"` (Resend lets `onboarding@resend.dev` send to your own Resend account email).
3. Optional: add `RESEND_API_KEY` and `ALERT_EMAIL_TO` to **GitHub repo secrets** as well so direct/manual failures also send email alerts.

### 2. Deploy Worker

```bash
cd scripts/radar-dispatcher
npx wrangler login
npx wrangler deploy

npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put ALERT_EMAIL_TO
npx wrangler secret put TRIGGER_SECRET   # optional, for POST /trigger manual tests
```

### 3. Smoke Test

```bash
# Health check
curl https://engineering-radar-dispatcher.<your-subdomain>.workers.dev/health

# Manual trigger (use ?force=true to bypass today's edition check)
curl -X POST \
  -H "Authorization: Bearer <TRIGGER_SECRET>" \
  "https://engineering-radar-dispatcher.<your-subdomain>.workers.dev/trigger?force=true"
```

## Notes on GitHub's Fallback Cron
`.github/workflows/engineering-radar.yml` still retains `cron: "23 1 * * *"` as a zero-cost dead-man fallback: if the Cloudflare Worker already published today's edition on time, GitHub's delayed run exits in ~0s via `hasEditionForDate()`.
