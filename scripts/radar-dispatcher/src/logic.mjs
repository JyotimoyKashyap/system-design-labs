/**
 * Pure scheduling, retry-backoff, run-matching, and DLQ email helpers
 * for the Engineering Radar Cloudflare Worker dispatcher.
 *
 * Kept free of `cloudflare:workers` imports so Node's built-in test runner
 * can unit-test every behavior directly via `npm test`.
 */

export function formatDateInTimezone(date = new Date(), timeZone = "Asia/Kolkata") {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function hasEditionForDate(radarData, targetDate) {
  if (!radarData || !Array.isArray(radarData.editions) || !targetDate) return false;
  return radarData.editions.some((ed) => ed?.date === targetDate);
}

/**
 * Computes exponential backoff with equal jitter: [expDelay / 2, expDelay].
 * Default progression (base=1800s / 30m, max=7200s / 2h):
 * - After attempt 1 fails: 15m – 30m
 * - After attempt 2 fails: 30m – 60m
 */
export function computeRetryDelaySeconds({
  failedAttempt,
  baseDelaySeconds = 1800,
  maxDelaySeconds = 7200,
  random = Math.random,
}) {
  const expDelay = Math.min(
    baseDelaySeconds * 2 ** Math.max(0, failedAttempt - 1),
    maxDelaySeconds
  );
  const half = expDelay / 2;
  return Math.max(60, Math.round(half + random() * half));
}

/**
 * Finds the newest `workflow_dispatch` run created at or after `dispatchedAtMs`
 * (allowing a 15s clock-skew grace window).
 */
export function selectMatchingRun(runs, dispatchedAtMs, skewMs = 15000) {
  if (!Array.isArray(runs) || runs.length === 0) return null;
  const threshold = dispatchedAtMs - skewMs;
  const matching = runs
    .filter((run) => {
      if (!run?.created_at) return false;
      const createdMs = Date.parse(run.created_at);
      return Number.isFinite(createdMs) && createdMs >= threshold;
    })
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return matching[0] || null;
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Builds the Resend email payload sent when all dispatch attempts fail
 * (acts as the Dead-Letter Queue alert without requiring a database).
 */
export function buildFailureEmailPayload({
  from,
  to,
  owner,
  repo,
  workflow,
  editionDate,
  timeZone,
  attempts,
}) {
  const maxAttempts = attempts.length;
  const subject = `[Engineering Radar] DLQ Alert: Failed after ${maxAttempts} attempt(s) (${editionDate})`;

  const textLines = [
    `The Systems Dispatch failed to publish Edition for ${editionDate} (${timeZone}) after ${maxAttempts} attempt(s).`,
    `Repository: ${owner}/${repo}`,
    `Workflow: ${workflow}`,
    ``,
    `Attempt History:`,
    ...attempts.map((a) => {
      const link = a.runUrl ? ` — ${a.runUrl}` : "";
      const detail = a.reason ? ` (${a.reason})` : "";
      return `  #${a.attempt} [${a.dispatchedAt}] ${a.outcome}${detail}${link}`;
    }),
    ``,
    `Next steps:`,
    `- Inspect the linked run logs (often a prolonged Gemini 503 outage).`,
    `- Trigger a manual rerun once upstream recovers via GitHub Actions -> Run workflow.`,
  ];

  const rowsHtml = attempts
    .map((a) => {
      const runCell = a.runUrl
        ? `<a href="${escapeHtml(a.runUrl)}">Run #${escapeHtml(a.runId || "logs")}</a>`
        : "—";
      return `
        <tr>
          <td style="padding:6px 10px;border:1px solid #d4d4d8;">#${escapeHtml(a.attempt)}</td>
          <td style="padding:6px 10px;border:1px solid #d4d4d8;">${escapeHtml(a.dispatchedAt)}</td>
          <td style="padding:6px 10px;border:1px solid #d4d4d8;">${escapeHtml(a.outcome)}</td>
          <td style="padding:6px 10px;border:1px solid #d4d4d8;">${escapeHtml(a.reason || "")}</td>
          <td style="padding:6px 10px;border:1px solid #d4d4d8;">${runCell}</td>
        </tr>`;
    })
    .join("");

  const html = `
    <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#111;line-height:1.5;">
      <h2 style="margin:0 0 12px;">Engineering Radar — DLQ Failure Alert</h2>
      <p style="margin:0 0 12px;">
        <strong>Edition Date:</strong> ${escapeHtml(editionDate)} (${escapeHtml(timeZone)})<br/>
        <strong>Repository:</strong> ${escapeHtml(owner)}/${escapeHtml(repo)}<br/>
        <strong>Workflow:</strong> ${escapeHtml(workflow)}<br/>
        <strong>Attempts Exhausted:</strong> ${maxAttempts}
      </p>
      <table style="border-collapse:collapse;font-size:13px;margin:12px 0;">
        <thead>
          <tr style="background:#f4f4f5;">
            <th style="padding:6px 10px;border:1px solid #d4d4d8;text-align:left;">Attempt</th>
            <th style="padding:6px 10px;border:1px solid #d4d4d8;text-align:left;">Dispatched (UTC)</th>
            <th style="padding:6px 10px;border:1px solid #d4d4d8;text-align:left;">Outcome</th>
            <th style="padding:6px 10px;border:1px solid #d4d4d8;text-align:left;">Reason</th>
            <th style="padding:6px 10px;border:1px solid #d4d4d8;text-align:left;">Logs</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <p style="font-size:13px;color:#52525b;">
        Tip: Once the upstream issue clears, rerun manually from GitHub Actions &rarr; Engineering Radar &rarr; Run workflow.
      </p>
    </div>
  `.trim();

  return {
    from,
    to: [to],
    subject,
    text: textLines.join("\n"),
    html,
  };
}
