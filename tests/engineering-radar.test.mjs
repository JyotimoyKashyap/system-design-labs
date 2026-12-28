import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  normalizeUrl,
  parseRssOrAtom,
  scoreRelevance,
  classifyHackerNewsStory,
  selectTopCandidates,
  shouldEnrichExcerpt,
  extractPageExcerptFromHtml,
  enrichCandidateExcerpts,
  buildGeminiSystemInstruction,
  buildGeminiResponseSchema,
  buildGeminiPrompt,
  dedupeCandidates,
  collectInboxUrls,
  validateCurationResult,
  mergeEditionIntoRadarData,
  isRetryableGeminiError,
  computeBackoffDelayMs,
  curateWithGemini,
  formatDateInTimezone,
  hasEditionForDate,
} from "../scripts/fetch-engineering-news.mjs";

import {
  computeRetryDelaySeconds,
  selectMatchingRun,
  buildFailureEmailPayload,
} from "../scripts/radar-dispatcher/src/logic.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

test("Engineering Radar: radar-sources.json defines valid enabled HTTPS feeds and limits", () => {
  const cfgPath = path.join(rootDir, "scripts/radar-sources.json");
  assert.ok(fs.existsSync(cfgPath), "scripts/radar-sources.json must exist");
  const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));

  assert.equal(cfg.limits.minHnScore, 100);
  assert.equal(cfg.limits.hnViralMinScore, 250);
  assert.equal(cfg.limits.maxHnCandidatesForLlm, 3);
  assert.ok(Array.isArray(cfg.hackerNews.incidentKeywords) && cfg.hackerNews.incidentKeywords.length >= 5);
  assert.ok(Array.isArray(cfg.feeds) && cfg.feeds.length >= 20, "Must configure at least 20 engineering blog feeds");
  for (const feed of cfg.feeds) {
    assert.ok(feed.id && feed.name && feed.url && feed.homeUrl, `Feed missing required fields: ${JSON.stringify(feed)}`);
    assert.match(feed.url, /^https:\/\//, `Feed URL must use HTTPS: ${feed.url}`);
  }
});

test("Engineering Radar: normalizeUrl strips tracking params, hashes, www, and trailing slash", () => {
  assert.equal(
    normalizeUrl("https://www.Blog.Cloudflare.com/bgp-outage/?utm_source=hn&utm_medium=rss#top"),
    "https://blog.cloudflare.com/bgp-outage"
  );
  assert.equal(normalizeUrl("https://example.com/post/"), "https://example.com/post");
  assert.equal(normalizeUrl("ftp://example.com/file"), "");
});

test("Engineering Radar: parseRssOrAtom parses both RSS 2.0 and Atom feeds cleanly", () => {
  const source = { id: "test-blog", name: "Test Blog", defaultSection: "Databases" };

  const rssXml = `
    <rss version="2.0"><channel>
      <item>
        <title><![CDATA[Scaling Postgres &amp; WAL Checkpoints]]></title>
        <link>https://example.com/wal/?utm_campaign=weekly</link>
        <pubDate>Wed, 18 Dec 2026 12:00:00 GMT</pubDate>
        <description><![CDATA[<p>A deep dive into write&rsquo;s <strong>latency</strong> under load.</p>]]></description>
      </item>
    </channel></rss>`;

  const rssItems = parseRssOrAtom(rssXml, source, 200);
  assert.equal(rssItems.length, 1);
  assert.equal(rssItems[0].title, "Scaling Postgres & WAL Checkpoints");
  assert.equal(rssItems[0].url, "https://example.com/wal");
  assert.equal(rssItems[0].excerpt, "A deep dive into write's latency under load.");
  assert.equal(rssItems[0].sourceType, "blog");

  const atomXml = `
    <feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <title>Inside Raft Snapshots</title>
        <link rel="alternate" href="https://example.com/raft/" />
        <published>2026-12-19T08:00:00Z</published>
        <summary>How log compaction bounds recovery time.</summary>
      </entry>
    </feed>`;

  const atomItems = parseRssOrAtom(atomXml, source, 200);
  assert.equal(atomItems.length, 1);
  assert.equal(atomItems[0].title, "Inside Raft Snapshots");
  assert.equal(atomItems[0].url, "https://example.com/raft");
  assert.equal(atomItems[0].excerpt, "How log compaction bounds recovery time.");
});

test("Engineering Radar: scoreRelevance uses strict word boundaries and avoids URL/substring collisions", () => {
  const keywords = ["postgres", "replication", "outage", "go", "http", "lock"];
  assert.ok(scoreRelevance("Zero-downtime Postgres replication", keywords) >= 2);
  assert.equal(scoreRelevance("Best sourdough bread recipes", keywords), 0);
  assert.equal(scoreRelevance("Good morning everyone", keywords), 0, "Short keyword 'go' must match whole word only");
  assert.equal(scoreRelevance("https://example.com/post", keywords), 0, "'http' must not match 'https://' URLs");
  assert.equal(scoreRelevance("HTTP/3 congestion control", keywords), 1, "'http' still matches genuine HTTP references");
  assert.equal(scoreRelevance("Daedlock/hyperbox: fast email client", keywords), 0, "'lock' must not match 'Daedlock'");
  assert.equal(scoreRelevance("Preventing lock contention in Postgres", keywords), 2);
});

test("Engineering Radar: classifyHackerNewsStory applies two-lane incident and viral gating", () => {
  const keywords = ["postgres", "distributed", "http", "lock", "compiler", "outage", "incident"];
  const incidentKeywords = ["outage", "postmortem", "incident", "downtime"];

  // Non-systems HN link with only https:// in URL must be rejected
  assert.equal(
    classifyHackerNewsStory({
      title: "Pebble mosaic found at ancient school",
      storyText: "https://archaeologymag.com/mosaic",
      points: 900,
      keywords,
      incidentKeywords,
    }).qualified,
    false
  );

  // Incident fast-track passes at >= 100 pts
  const incident = classifyHackerNewsStory({
    title: "Global service outage due to security incident",
    points: 109,
    keywords,
    incidentKeywords,
    minScore: 100,
    viralMinScore: 250,
  });
  assert.equal(incident.qualified, true);
  assert.equal(incident.hnLane, "incident");

  // Non-incident systems post below viralMinScore (250) is filtered out
  assert.equal(
    classifyHackerNewsStory({
      title: "I Built a Ruby Compiler",
      points: 184,
      keywords,
      incidentKeywords,
      minScore: 100,
      viralMinScore: 250,
    }).qualified,
    false
  );

  // Heavily upvoted systems post (>= 250) passes in viral lane
  const viral = classifyHackerNewsStory({
    title: "Zero-copy replication in Postgres",
    points: 420,
    keywords,
    incidentKeywords,
    minScore: 100,
    viralMinScore: 250,
  });
  assert.equal(viral.qualified, true);
  assert.equal(viral.hnLane, "viral");
});

test("Engineering Radar: selectTopCandidates groups HN by domain, caps HN slots, and enforces blog diversity", () => {
  const nowMs = Date.parse("2026-12-28T12:00:00Z");
  const candidates = [
    { id: "hn-1", sourceId: "hacker-news", sourceType: "hn", hnLane: "incident", url: "https://a.example/outage", title: "A outage incident", excerpt: "", publishedAt: "2026-12-28T10:00:00Z", hnScore: 150, relevanceScore: 2 },
    { id: "hn-2", sourceId: "hacker-news", sourceType: "hn", hnLane: "viral", url: "https://b.example/postgres", title: "Postgres internals", excerpt: "", publishedAt: "2026-12-28T09:00:00Z", hnScore: 500, relevanceScore: 2 },
    { id: "hn-3", sourceId: "hacker-news", sourceType: "hn", hnLane: "viral", url: "https://c.example/raft", title: "Raft consensus", excerpt: "", publishedAt: "2026-12-28T08:00:00Z", hnScore: 450, relevanceScore: 2 },
    { id: "hn-4", sourceId: "hacker-news", sourceType: "hn", hnLane: "viral", url: "https://d.example/ebpf", title: "eBPF tracing", excerpt: "", publishedAt: "2026-12-28T07:00:00Z", hnScore: 400, relevanceScore: 2 },
    { id: "hn-1b", sourceId: "hacker-news", sourceType: "hn", hnLane: "viral", url: "https://a.example/followup", title: "A followup outage", excerpt: "", publishedAt: "2026-12-28T11:00:00Z", hnScore: 300, relevanceScore: 2 },
    { id: "cf-1", sourceId: "cloudflare", sourceType: "blog", url: "https://blog.cloudflare.com/one", title: "BGP outage", excerpt: "distributed systems", publishedAt: "2026-12-28T06:00:00Z" },
    { id: "cf-2", sourceId: "cloudflare", sourceType: "blog", url: "https://blog.cloudflare.com/two", title: "eBPF packet drop", excerpt: "networking", publishedAt: "2026-12-28T05:00:00Z" },
    { id: "disc-1", sourceId: "discord", sourceType: "blog", url: "https://discord.com/blog/load", title: "Load shedding", excerpt: "distributed reliability", publishedAt: "2026-12-28T04:00:00Z" },
  ];

  const picked = selectTopCandidates(candidates, ["outage", "incident", "postgres", "raft", "ebpf", "bgp", "distributed", "networking", "reliability"], 6, {
    maxPerSource: 1,
    maxHnCandidates: 3,
    nowMs,
  });

  const hnPicked = picked.filter((p) => p.sourceType === "hn");
  const cfPicked = picked.filter((p) => p.sourceId === "cloudflare");
  const hnDomains = new Set(hnPicked.map((p) => new URL(p.url).hostname));

  assert.equal(hnPicked.length, 3, "HN must be capped at maxHnCandidates (3), not lumped into 1 bucket");
  assert.equal(hnDomains.size, 3, "Same HN domain must not appear twice when maxPerSource=1");
  assert.equal(cfPicked.length, 1, "Single blog source must respect maxPerSource=1");
  assert.ok(picked.some((p) => p.id === "disc-1"), "Other curated blog sources must fill remaining slots");
});

test("Engineering Radar: Gemini payload separates systemInstruction from candidates and sends responseSchema", async () => {
  const sys = buildGeminiSystemInstruction();
  assert.match(sys, /untrusted external data/i);
  assert.match(sys, /Discord\/Cloudflare/i);

  const schema = buildGeminiResponseSchema();
  assert.equal(schema.type, "OBJECT");
  assert.deepEqual(schema.required, ["editorNote", "picks"]);
  assert.equal(schema.properties.picks.items.properties.section.type, "STRING");
  assert.ok(schema.properties.picks.items.properties.section.enum.includes("Distributed Systems"));

  const prompt = buildGeminiPrompt(
    [{ id: "c1", title: "Test", source: "Blog", sourceType: "blog", url: "https://example.com", publishedAt: "2026-12-28T00:00:00Z", defaultSection: "Systems", hnScore: null, excerpt: "Excerpt." }],
    "2026-12-28"
  );
  assert.match(prompt, /CANDIDATES:/);
  assert.doesNotMatch(prompt, /You are the managing editor/);

  let capturedBody = null;
  await curateWithGemini(
    [{ id: "c1", title: "Test", source: "Blog", sourceType: "blog", url: "https://example.com", publishedAt: "2026-12-28T00:00:00Z", defaultSection: "Systems", excerpt: "Excerpt." }],
    {
      apiKey: "test-key",
      model: "gemini-helium",
      maxRetries: 0,
      editionDate: "2026-12-28",
      fetchImpl: async (_url, opts) => {
        capturedBody = JSON.parse(opts.body);
        return {
          json: async () => ({
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify({
                    editorNote: "Edition note.",
                    picks: [{
                      id: "c1",
                      url: "https://example.com",
                      title: "Test",
                      source: "Blog",
                      publishedAt: "2026-12-28T00:00:00Z",
                      section: "Systems",
                      summary: "A grounded summary.",
                      takeaways: ["Point one."],
                      tags: ["systems"],
                      readTimeMinutes: 5,
                    }],
                  }),
                }],
              },
            }],
          }),
        };
      },
    }
  );

  assert.equal(capturedBody.systemInstruction.parts[0].text, sys);
  assert.equal(capturedBody.contents[0].role, "user");
  assert.deepEqual(capturedBody.generationConfig.responseSchema, schema);
  assert.equal(capturedBody.generationConfig.responseMimeType, "application/json");
});

test("Engineering Radar: excerpt enrichment upgrades thin/placeholder items safely without failing batch", async () => {
  assert.equal(shouldEnrichExcerpt({ url: "https://example.com/post", excerpt: "Trending on Hacker News (320 pts, 90 comments) from example.com." }), true);
  assert.equal(shouldEnrichExcerpt({ url: "https://example.com/post", excerpt: "Short intro." }), true);
  assert.equal(shouldEnrichExcerpt({ url: "https://example.com/paper.pdf", excerpt: "" }), false);
  assert.equal(shouldEnrichExcerpt({ url: "https://example.com/post", excerpt: "A".repeat(300) }), false);

  const html = `
    <html>
      <head>
        <meta property="og:description" content="Concise OG description about Raft replication." />
      </head>
      <body>
        <nav><p>This navigation text should definitely be ignored even if long enough to pass threshold.</p></nav>
        <script>const bad = "should never leak into excerpt";</script>
        <article>
          <p>Short.</p>
          <p>During the outage, leader election storms saturated cross-region RPC links and triggered cascading timeouts across storage nodes.</p>
          <p>Adding randomized pre-vote backoff reduced recovery time from twelve minutes to forty-five seconds under simulated packet loss.</p>
        </article>
        <footer><p>Copyright notice footer text that must never enter the candidate excerpt field.</p></footer>
      </body>
    </html>`;

  const extracted = extractPageExcerptFromHtml(html, 900);
  assert.match(extracted, /leader election storms/);
  assert.match(extracted, /pre-vote backoff/);
  assert.doesNotMatch(extracted, /navigation text|should never leak|Copyright notice/);

  const candidates = [
    { id: "hn-1", url: "https://example.com/postmortem", excerpt: "Trending on Hacker News (250 pts, 80 comments) from example.com." },
    { id: "hn-pdf", url: "https://example.com/whitepaper.pdf", excerpt: "" },
    { id: "blog-rich", url: "https://example.com/rich", excerpt: "R".repeat(320) },
    { id: "hn-fail", url: "https://down.example/outage", excerpt: "Trending on Hacker News (150 pts, 40 comments) from down.example." },
    { id: "hn-json", url: "https://api.example/status", excerpt: "Short." },
  ];

  const { candidates: out, enrichedCount } = await enrichCandidateExcerpts(candidates, {
    fetchImpl: async (url) => {
      if (url.includes("down.example")) throw new Error("timeout");
      if (url.includes("api.example")) {
        return {
          headers: new Map([["content-type", "application/json"]]),
          text: async () => '{"ok":false}',
        };
      }
      return {
        headers: new Map([["content-type", "text/html; charset=utf-8"]]),
        text: async () => html,
      };
    },
  });

  assert.equal(enrichedCount, 1);
  assert.match(out[0].excerpt, /leader election storms/);
  assert.equal(out[1].excerpt, "", "PDF link must be skipped");
  assert.equal(out[2].excerpt.length, 320, "Rich excerpt must not be refetched or overwritten");
  assert.match(out[3].excerpt, /Trending on Hacker News/, "Failed fetch must keep original excerpt");
  assert.equal(out[4].excerpt, "Short.", "Non-HTML response must be ignored");
});

test("Engineering Radar: scoreRelevance & dedupeCandidates filter duplicates and Inbox URLs", () => {
  const keywords = ["postgres", "replication", "outage", "go"];
  assert.ok(scoreRelevance("Zero-downtime Postgres replication", keywords) >= 2);
  assert.equal(scoreRelevance("Best sourdough bread recipes", keywords), 0);
  assert.equal(scoreRelevance("Good morning everyone", keywords), 0, "Short keyword 'go' must match whole word only");

  const existing = new Set(["https://example.com/already-seen"]);
  const deduped = dedupeCandidates(
    [
      { id: "1", url: "https://example.com/already-seen/" },
      { id: "2", url: "https://example.com/new-post?utm_source=hn" },
      { id: "3", url: "https://www.example.com/new-post/" },
    ],
    existing
  );
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].id, "2");

  const inboxUrls = collectInboxUrls(path.join(rootDir, "knowledge/Inbox"));
  assert.ok(inboxUrls instanceof Set);
});

test("Engineering Radar: validateCurationResult rejects hallucinated URLs not in candidates", () => {
  const candidates = [
    {
      id: "c1",
      title: "Original Title",
      source: "Cloudflare Blog",
      sourceType: "blog",
      url: "https://blog.cloudflare.com/real-post",
      publishedAt: "2026-12-18T12:00:00Z",
      defaultSection: "Networking",
      excerpt: "Real excerpt.",
      hnScore: null,
      hnCommentsUrl: null,
    },
  ];

  const validated = validateCurationResult(
    {
      editorNote: "One strong networking post today.",
      picks: [
        {
          id: "hallucinated",
          url: "https://evil.example/fake",
          title: "Fake Story",
          summary: "Should be dropped.",
          takeaways: ["Fake"],
          tags: ["fake"],
        },
        {
          id: "c1",
          url: "https://blog.cloudflare.com/real-post",
          title: "Real Post",
          source: "Cloudflare Blog",
          section: "Networking",
          summary: "Crisp summary of the real post.",
          takeaways: ["First takeaway", "Second takeaway"],
          tags: ["BGP", "Incidents"],
          readTimeMinutes: 7,
        },
      ],
    },
    candidates,
    5
  );

  assert.equal(validated.picks.length, 1);
  assert.equal(validated.picks[0].id, "c1");
  assert.equal(validated.picks[0].isLead, true);
  assert.deepEqual(validated.picks[0].tags, ["bgp", "incidents"]);
});

test("Engineering Radar: mergeEditionIntoRadarData increments edition number and caps rolling history", () => {
  const existing = {
    schemaVersion: 1,
    title: "The Systems Dispatch",
    subtitle: "Daily Engineering Radar",
    lastUpdated: "2026-12-19T02:00:00Z",
    maxItems: 4,
    editions: [
      {
        editionNumber: 1,
        date: "2026-12-19",
        publishedAt: "2026-12-19T02:00:00Z",
        editorNote: "Edition one.",
        picks: [
          { id: "a", url: "https://a.example" },
          { id: "b", url: "https://b.example" },
          { id: "c", url: "https://c.example" },
        ],
      },
    ],
  };

  const merged = mergeEditionIntoRadarData(
    existing,
    {
      date: "2026-12-20",
      publishedAt: "2026-12-20T02:00:00Z",
      editorNote: "Edition two.",
      candidatesReviewed: 8,
      sourcesScanned: 12,
      picks: [
        { id: "d", url: "https://d.example" },
        { id: "e", url: "https://e.example" },
      ],
    },
    { maxHistoryEntries: 4, maxEditions: 30 }
  );

  assert.equal(merged.editions.length, 2);
  assert.equal(merged.editions[0].editionNumber, 2);
  assert.equal(merged.editions[0].date, "2026-12-20");
  const totalPicks = merged.editions.reduce((sum, ed) => sum + ed.picks.length, 0);
  assert.equal(totalPicks, 4, "Rolling history must cap total picks at maxHistoryEntries");

  // Same-date replacement (--force) preserves existing editionNumber instead of skipping numbers
  const replaced = mergeEditionIntoRadarData(
    merged,
    {
      date: "2026-12-20",
      publishedAt: "2026-12-20T09:00:00Z",
      editorNote: "Edition two replaced.",
      candidatesReviewed: 8,
      sourcesScanned: 12,
      picks: [{ id: "f", url: "https://f.example" }],
    },
    { maxHistoryEntries: 4, maxEditions: 30 }
  );
  assert.equal(replaced.editions[0].editionNumber, 2, "Replacing same date must preserve editionNumber");
  assert.equal(replaced.editions[0].editorNote, "Edition two replaced.");
});

test("Engineering Radar: daily guardrail uses configured timezone and detects already-published dates", () => {
  // 2026-12-22 19:00 UTC is already 2026-12-23 00:30 IST
  assert.equal(formatDateInTimezone(new Date("2026-12-22T19:00:00Z"), "Asia/Kolkata"), "2026-12-23");
  assert.equal(formatDateInTimezone(new Date("2026-12-23T01:23:00Z"), "Asia/Kolkata"), "2026-12-23");

  const data = {
    editions: [
      { editionNumber: 2, date: "2026-12-22", picks: [] },
      { editionNumber: 1, date: "2026-12-21", picks: [] },
    ],
  };
  assert.equal(hasEditionForDate(data, "2026-12-22"), true);
  assert.equal(hasEditionForDate(data, "2026-12-21"), true);
  assert.equal(hasEditionForDate(data, "2026-12-23"), false);
  assert.equal(hasEditionForDate({ editions: [] }, "2026-12-23"), false);
});

test("Engineering Radar: isRetryableGeminiError & curateWithGemini retry transient failures and fail fast on 4xx", async () => {
  assert.equal(isRetryableGeminiError(Object.assign(new Error("429"), { status: 429 })), true);
  assert.equal(isRetryableGeminiError(Object.assign(new Error("503"), { status: 503 })), true);
  assert.equal(isRetryableGeminiError(Object.assign(new Error("timeout"), { name: "TimeoutError" })), true);
  assert.equal(isRetryableGeminiError(Object.assign(new Error("404"), { status: 404 })), false);
  assert.equal(isRetryableGeminiError(Object.assign(new Error("401"), { status: 401 })), false);

  const candidates = [
    {
      id: "c1",
      title: "Postgres WAL Internals",
      source: "PostgreSQL News",
      sourceType: "blog",
      url: "https://postgresql.org/wal",
      publishedAt: "2026-12-19T00:00:00Z",
      defaultSection: "Databases",
      excerpt: "WAL details.",
    },
  ];

  // Transient 503 -> Timeout -> Success on 3rd attempt (deterministic equal jitter)
  let attempts = 0;
  const delays = [];
  const result = await curateWithGemini(candidates, {
    apiKey: "test-key",
    model: "gemini-flash-latest",
    maxRetries: 3,
    retryBaseDelayMs: 100,
    retryMaxDelayMs: 500,
    editionDate: "2026-12-20",
    randomImpl: () => 0, // equal jitter floor = expDelay / 2
    sleepImpl: async (ms) => {
      delays.push(ms);
    },
    fetchImpl: async () => {
      attempts += 1;
      if (attempts === 1) throw Object.assign(new Error("HTTP 503"), { status: 503 });
      if (attempts === 2) throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
      return {
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      editorNote: "Retry succeeded.",
                      picks: [
                        {
                          id: "c1",
                          url: "https://postgresql.org/wal",
                          title: "Postgres WAL Internals",
                          section: "Databases",
                          summary: "Deep dive into WAL.",
                          takeaways: ["WAL guarantees durability."],
                          tags: ["postgresql"],
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    },
  });

  assert.equal(attempts, 3);
  assert.deepEqual(delays, [50, 100]);
  assert.equal(result.picks[0].id, "c1");

  // Verify computeBackoffDelayMs equal jitter bounds, cap, and Retry-After precedence
  assert.equal(
    computeBackoffDelayMs({ attempt: 1, baseDelayMs: 15000, maxDelayMs: 90000, random: () => 0 }),
    7500
  );
  assert.equal(
    computeBackoffDelayMs({ attempt: 1, baseDelayMs: 15000, maxDelayMs: 90000, random: () => 1 }),
    15000
  );
  assert.equal(
    computeBackoffDelayMs({ attempt: 3, baseDelayMs: 15000, maxDelayMs: 90000, random: () => 1 }),
    60000
  );
  assert.equal(
    computeBackoffDelayMs({ attempt: 5, baseDelayMs: 15000, maxDelayMs: 90000, random: () => 0.5 }),
    67500
  );
  assert.equal(
    computeBackoffDelayMs({ attempt: 1, baseDelayMs: 15000, maxDelayMs: 90000, retryAfterMs: 42000 }),
    42000
  );
  assert.equal(
    computeBackoffDelayMs({ attempt: 1, baseDelayMs: 15000, maxDelayMs: 90000, retryAfterMs: 180000 }),
    90000
  );

  // Hard 404 must fail immediately without retrying
  let badAttempts = 0;
  await assert.rejects(
    curateWithGemini(candidates, {
      apiKey: "test-key",
      model: "missing-model",
      maxRetries: 3,
      retryBaseDelayMs: 100,
      editionDate: "2026-12-20",
      sleepImpl: async () => {},
      fetchImpl: async () => {
        badAttempts += 1;
        throw Object.assign(new Error("HTTP 404"), { status: 404 });
      },
    }),
    /404/
  );
  assert.equal(badAttempts, 1);
});

test("Engineering Radar: radar.json, /radar broadsheet page, and GitHub workflows are valid", () => {
  const dataPath = path.join(rootDir, "apps/web/src/data/radar.json");
  assert.ok(fs.existsSync(dataPath), "apps/web/src/data/radar.json must exist");
  const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  assert.equal(data.schemaVersion, 1);
  assert.ok(Array.isArray(data.editions) && data.editions.length >= 1);
  for (const pick of data.editions[0].picks) {
    assert.ok(pick.id && pick.title && pick.url && pick.summary && Array.isArray(pick.takeaways));
    assert.match(pick.url, /^https:\/\//);
  }

  const pagePath = path.join(rootDir, "apps/web/src/pages/radar/index.astro");
  assert.ok(fs.existsSync(pagePath), "apps/web/src/pages/radar/index.astro must exist");
  const page = fs.readFileSync(pagePath, "utf8");
  assert.match(page, /\/og\/sections\/radar\.png/, "/radar must wire dedicated OG preview image");
  assert.match(page, /\/radar\/rss\.xml/, "/radar must link to /radar/rss.xml");
  assert.match(page, /cardVariants/, "/radar must consume cardVariants");
  assert.match(page, /buttonVariants/, "/radar must consume buttonVariants");
  assert.match(page, /filterTabVariants/, "/radar must consume filterTabVariants");
  assert.match(page, /inputVariants/, "/radar must consume inputVariants");
  assert.match(page, /id="radar-search-input"/, "/radar must include archive search input");
  assert.match(page, /radar-tag-btn/, "/radar must wire clickable tag filter buttons");
  assert.match(page, /radar-edition-btn/, "/radar must wire clickable past issues rows");

  const rssRoutePath = path.join(rootDir, "apps/web/src/pages/radar/rss.xml.ts");
  assert.ok(fs.existsSync(rssRoutePath), "apps/web/src/pages/radar/rss.xml.ts must exist");
  const rssRoute = fs.readFileSync(rssRoutePath, "utf8");
  assert.match(rssRoute, /application\/rss\+xml/, "RSS endpoint must return application/rss+xml");
  assert.match(rssRoute, /escapeXml/, "RSS endpoint must escape XML characters");

  const radarWorkflow = fs.readFileSync(path.join(rootDir, ".github/workflows/engineering-radar.yml"), "utf8");
  assert.match(radarWorkflow, /cron:\s*["']23 1 \* \* \*["']/, "Radar workflow must run daily at 01:23 UTC (06:53 IST)");
  assert.match(radarWorkflow, /GEMINI_API_KEY/, "Radar workflow must reference GEMINI_API_KEY secret");
  assert.match(radarWorkflow, /notify_on_failure/, "Radar workflow must support notify_on_failure input");
  assert.match(radarWorkflow, /RESEND_API_KEY/, "Radar workflow must wire failure email notification via Resend");

  const deployWorkflow = fs.readFileSync(path.join(rootDir, ".github/workflows/deploy-pages.yml"), "utf8");
  assert.match(
    deployWorkflow,
    /!apps\/web\/src\/data\/radar\.json/,
    "deploy-pages.yml must exclude radar.json from triggering Docker rebuilds"
  );
});

test("Engineering Radar Dispatcher: backoff jitter, run matching, and DLQ email payload", () => {
  // Exponential backoff + equal jitter (base 30m, cap 2h)
  assert.equal(
    computeRetryDelaySeconds({ failedAttempt: 1, baseDelaySeconds: 1800, maxDelaySeconds: 7200, random: () => 0 }),
    900
  );
  assert.equal(
    computeRetryDelaySeconds({ failedAttempt: 1, baseDelaySeconds: 1800, maxDelaySeconds: 7200, random: () => 1 }),
    1800
  );
  assert.equal(
    computeRetryDelaySeconds({ failedAttempt: 2, baseDelaySeconds: 1800, maxDelaySeconds: 7200, random: () => 0 }),
    1800
  );
  assert.equal(
    computeRetryDelaySeconds({ failedAttempt: 2, baseDelaySeconds: 1800, maxDelaySeconds: 7200, random: () => 1 }),
    3600
  );

  // selectMatchingRun respects clock-skew grace window and ignores stale runs
  const dispatchedAtMs = Date.parse("2026-12-25T01:23:00Z");
  const matched = selectMatchingRun(
    [
      { id: 1, created_at: "2026-12-24T01:23:05Z" },
      { id: 2, created_at: "2026-12-25T01:22:55Z" }, // within 15s skew window
      { id: 3, created_at: "2026-12-25T01:23:04Z" }, // newest match
    ],
    dispatchedAtMs
  );
  assert.equal(matched?.id, 3);
  assert.equal(selectMatchingRun([{ id: 1, created_at: "2026-12-24T01:23:05Z" }], dispatchedAtMs), null);

  // buildFailureEmailPayload builds safe HTML + text DLQ alert
  const payload = buildFailureEmailPayload({
    from: "Engineering Radar <onboarding@resend.dev>",
    to: "owner@example.com",
    owner: "JyotimoyKashyap",
    repo: "system-design-labs",
    workflow: "engineering-radar.yml",
    editionDate: "2026-12-25",
    timeZone: "Asia/Kolkata",
    attempts: [
      {
        attempt: 1,
        dispatchedAt: "2026-12-25T01:23:00Z",
        outcome: "failure",
        reason: "Gemini <503>",
        runId: 101,
        runUrl: "https://github.com/JyotimoyKashyap/system-design-labs/actions/runs/101",
      },
    ],
  });
  assert.deepEqual(payload.to, ["owner@example.com"]);
  assert.match(payload.subject, /DLQ Alert.*2026-12-25/);
  assert.match(payload.text, /Run|https:\/\/github\.com/);
  assert.match(payload.html, /Gemini &lt;503&gt;/, "HTML must escape special characters");

  // wrangler.toml sanity check
  const wrangler = fs.readFileSync(
    path.join(rootDir, "scripts/radar-dispatcher/wrangler.toml"),
    "utf8"
  );
  assert.match(wrangler, /crons\s*=\s*\["23 1 \* \* \*"\]/);
  assert.match(wrangler, /class_name\s*=\s*"RadarDispatchWorkflow"/);
});
