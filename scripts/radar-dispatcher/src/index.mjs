import { WorkflowEntrypoint } from "cloudflare:workers";
import {
  buildFailureEmailPayload,
  computeRetryDelaySeconds,
  formatDateInTimezone,
  hasEditionForDate,
  selectMatchingRun,
} from "./logic.mjs";

const USER_AGENT = "EngineeringRadar-CFDispatcher/1.0";
const INITIAL_POLL_DELAY = "4 minutes";
const FOLLOWUP_POLL_DELAY = "2 minutes";
const MAX_POLL_CHECKS = 4; // ~10 minutes total per attempt

function githubHeaders(token, accept = "application/vnd.github+json") {
  return {
    Authorization: `Bearer ${token}`,
    Accept: accept,
    "User-Agent": USER_AGENT,
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

async function checkEditionExists(env, editionDate) {
  const url = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/apps/web/src/data/radar.json?ref=${encodeURIComponent(env.GITHUB_REF || "main")}`;
  const res = await fetch(url, {
    headers: githubHeaders(env.GITHUB_TOKEN, "application/vnd.github.raw+json"),
  });
  if (!res.ok) {
    throw new Error(`Failed to read radar.json from GitHub (HTTP ${res.status})`);
  }
  const radarData = await res.json();
  return hasEditionForDate(radarData, editionDate);
}

async function dispatchWorkflow(env, attempt) {
  const url = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/actions/workflows/${encodeURIComponent(env.GITHUB_WORKFLOW)}/dispatches`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      ...githubHeaders(env.GITHUB_TOKEN),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      ref: env.GITHUB_REF || "main",
      inputs: {
        dry_run: "false",
        force: "false",
        attempt: String(attempt),
        // Worker owns retries & sends one consolidated DLQ alert if all attempts fail
        notify_on_failure: "false",
      },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`workflow_dispatch failed (HTTP ${res.status}): ${body.slice(0, 300)}`);
  }
  return { dispatchedAt: new Date().toISOString(), dispatchedAtMs: Date.now() };
}

async function fetchLatestRunSince(env, dispatchedAtMs) {
  const url = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/actions/workflows/${encodeURIComponent(env.GITHUB_WORKFLOW)}/runs?event=workflow_dispatch&branch=${encodeURIComponent(env.GITHUB_REF || "main")}&per_page=10`;
  const res = await fetch(url, {
    headers: githubHeaders(env.GITHUB_TOKEN),
  });
  if (!res.ok) {
    throw new Error(`Failed to list workflow runs (HTTP ${res.status})`);
  }
  const payload = await res.json();
  return selectMatchingRun(payload.workflow_runs, dispatchedAtMs);
}

async function sendDlqEmail(env, editionDate, timeZone, attempts) {
  if (!env.RESEND_API_KEY || !env.ALERT_EMAIL_TO) {
    console.warn("[radar-dispatcher] RESEND_API_KEY or ALERT_EMAIL_TO not set; skipping DLQ email.");
    return { sent: false, reason: "missing_email_secrets" };
  }

  const emailPayload = buildFailureEmailPayload({
    from: env.ALERT_EMAIL_FROM || "Engineering Radar <onboarding@resend.dev>",
    to: env.ALERT_EMAIL_TO,
    owner: env.GITHUB_OWNER,
    repo: env.GITHUB_REPO,
    workflow: env.GITHUB_WORKFLOW,
    editionDate,
    timeZone,
    attempts,
  });

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(emailPayload),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend API failed (HTTP ${res.status}): ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  return { sent: true, id: data?.id || null };
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export class RadarDispatchWorkflow extends WorkflowEntrypoint {
  async run(event, step) {
    const timeZone = this.env.RADAR_TIMEZONE || "Asia/Kolkata";
    const maxAttempts = Math.max(1, Number(this.env.MAX_DISPATCH_ATTEMPTS) || 3);
    const baseDelaySeconds = Math.max(60, Number(this.env.RETRY_BASE_DELAY_SECONDS) || 1800);
    const maxDelaySeconds = Math.max(baseDelaySeconds, Number(this.env.RETRY_MAX_DELAY_SECONDS) || 7200);

    // Resolve editionDate inside step.do so workflow replays stay deterministic
    const editionDate = await step.do("resolve-edition-date", async () => {
      return event.payload?.editionDate || formatDateInTimezone(new Date(), timeZone);
    });

    const skipPrecheck = Boolean(event.payload?.force);
    if (!skipPrecheck) {
      const alreadyPublished = await step.do(
        "check-edition-exists",
        { retries: { limit: 2, delay: "15 seconds", backoff: "exponential" } },
        async () => checkEditionExists(this.env, editionDate)
      );
      if (alreadyPublished) {
        return { status: "skipped", reason: "already_published", editionDate };
      }
    }

    const attemptHistory = [];

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let dispatchInfo;
      try {
        dispatchInfo = await step.do(
          `dispatch-attempt-${attempt}`,
          { retries: { limit: 2, delay: "30 seconds", backoff: "exponential" } },
          async () => dispatchWorkflow(this.env, attempt)
        );
      } catch (err) {
        attemptHistory.push({
          attempt,
          dispatchedAt: new Date().toISOString(),
          outcome: "dispatch_error",
          reason: err.message,
          runId: null,
          runUrl: null,
        });
        if (attempt < maxAttempts) {
          const delaySeconds = await step.do(`compute-backoff-${attempt}`, async () =>
            computeRetryDelaySeconds({ failedAttempt: attempt, baseDelaySeconds, maxDelaySeconds })
          );
          await step.sleep(`backoff-after-attempt-${attempt}`, `${delaySeconds} seconds`);
        }
        continue;
      }

      // Allow runner pickup + RSS fetch + Gemini curation (with retries/jitter) to finish
      await step.sleep(`wait-initial-attempt-${attempt}`, INITIAL_POLL_DELAY);

      let finalRun = null;
      for (let poll = 1; poll <= MAX_POLL_CHECKS; poll++) {
        const run = await step.do(
          `poll-attempt-${attempt}-check-${poll}`,
          { retries: { limit: 2, delay: "15 seconds", backoff: "exponential" } },
          async () => fetchLatestRunSince(this.env, dispatchInfo.dispatchedAtMs)
        );

        if (run && run.status === "completed") {
          finalRun = run;
          break;
        }

        if (poll < MAX_POLL_CHECKS) {
          await step.sleep(`wait-poll-attempt-${attempt}-check-${poll}`, FOLLOWUP_POLL_DELAY);
        } else {
          finalRun = run;
        }
      }

      if (finalRun && finalRun.status === "completed" && finalRun.conclusion === "success") {
        return {
          status: "succeeded",
          editionDate,
          attempt,
          runId: finalRun.id,
          runUrl: finalRun.html_url,
        };
      }

      const outcome = !finalRun
        ? "run_not_found"
        : finalRun.status !== "completed"
          ? "timed_out"
          : finalRun.conclusion || "failure";

      attemptHistory.push({
        attempt,
        dispatchedAt: dispatchInfo.dispatchedAt,
        outcome,
        reason:
          outcome === "timed_out"
            ? "Workflow still running after ~10m polling window"
            : outcome === "run_not_found"
              ? "No matching workflow_dispatch run appeared"
              : `GitHub Actions conclusion: ${outcome}`,
        runId: finalRun?.id ?? null,
        runUrl: finalRun?.html_url ?? null,
      });

      if (attempt < maxAttempts) {
        const delaySeconds = await step.do(`compute-backoff-${attempt}`, async () =>
          computeRetryDelaySeconds({ failedAttempt: attempt, baseDelaySeconds, maxDelaySeconds })
        );
        await step.sleep(`backoff-after-attempt-${attempt}`, `${delaySeconds} seconds`);
      }
    }

    // All attempts exhausted -> send Dead-Letter Queue alert email
    const emailResult = await step.do(
      "send-dlq-failure-email",
      { retries: { limit: 2, delay: "30 seconds", backoff: "exponential" } },
      async () => sendDlqEmail(this.env, editionDate, timeZone, attemptHistory)
    );

    return {
      status: "failed_dlq",
      editionDate,
      attempts: attemptHistory,
      emailResult,
    };
  }
}

export default {
  async scheduled(controller, env, ctx) {
    const timeZone = env.RADAR_TIMEZONE || "Asia/Kolkata";
    const editionDate = formatDateInTimezone(new Date(controller.scheduledTime || Date.now()), timeZone);
    // Deterministic instance ID deduplicates rare at-least-once duplicate cron fires
    const instanceId = `radar-dispatch-${editionDate}`;

    ctx.waitUntil(
      (async () => {
        try {
          const instance = await env.RADAR_WORKFLOW.create({
            id: instanceId,
            params: { editionDate, source: "cron", cron: controller.cron },
          });
          console.log(`[radar-dispatcher] Started workflow ${instance.id} for ${editionDate}.`);
        } catch (err) {
          // Cloudflare Workflows throws if an instance with the same ID already exists
          if (/already exists/i.test(String(err?.message || ""))) {
            console.log(`[radar-dispatcher] Duplicate cron ignored; instance ${instanceId} already exists.`);
            return;
          }
          throw err;
        }
      })()
    );
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({ ok: true, service: "engineering-radar-dispatcher" });
    }

    if (request.method === "POST" && url.pathname === "/trigger") {
      if (!env.TRIGGER_SECRET) {
        return Response.json({ error: "TRIGGER_SECRET not configured" }, { status: 503 });
      }
      const auth = request.headers.get("Authorization") || "";
      const expected = `Bearer ${env.TRIGGER_SECRET}`;
      if (!timingSafeEqual(auth, expected)) {
        return Response.json({ error: "Unauthorized" }, { status: 401 });
      }

      const timeZone = env.RADAR_TIMEZONE || "Asia/Kolkata";
      const editionDate = formatDateInTimezone(new Date(), timeZone);
      const force = url.searchParams.get("force") === "true";
      const id = force
        ? `radar-manual-${editionDate}-${Date.now()}`
        : `radar-dispatch-${editionDate}`;

      const instance = await env.RADAR_WORKFLOW.create({
        id,
        params: { editionDate, source: "manual", force },
      });
      return Response.json({ ok: true, id: instance.id, editionDate, force }, { status: 202 });
    }

    return Response.json({ error: "Not found" }, { status: 404 });
  },
};
