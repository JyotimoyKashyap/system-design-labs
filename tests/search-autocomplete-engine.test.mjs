import test from "node:test";
import assert from "node:assert/strict";
import {
  SearchAutoCompleteService,
  TimeDecayRankingStrategy,
  isValidQuery,
} from "../apps/web/src/lld-demos/search-auto-complete/engine.ts";

test("SearchAutocomplete Engine: Validates alphabet and degrades gracefully on invalid input", () => {
  const service = new SearchAutoCompleteService({ seedNowMs: 1_000_000 });

  assert.equal(isValidQuery("system design"), true);
  assert.equal(isValidQuery("sys123"), false);
  assert.equal(isValidQuery("a".repeat(21)), false);

  const invalidRes = service.getSuggestions("sys123", 1_000_000);
  assert.equal(invalidRes.valid, false);
  assert.deepEqual(invalidRes.suggestions, []);
});

test("SearchAutocomplete Engine: Ranks by frequency descending with deterministic alphabetical tie-breaking", () => {
  const t0 = 2_000_000;
  const service = new SearchAutoCompleteService({ k: 5, batchThreshold: 1, seedNowMs: t0 });

  // Seed has "apple" (6) and "apply" (6) -> "apple" must come before "apply"
  const appRes = service.getSuggestions("app", t0);
  assert.deepEqual(
    appRes.suggestions.map((s) => s.query),
    ["apple", "apply"],
  );

  // Record "apply" once -> "apply" (7) overtakes "apple" (6)
  service.recordQuery("apply", t0 + 1_000);
  const afterBoost = service.getSuggestions("app", t0 + 1_000);
  assert.deepEqual(
    afterBoost.suggestions.map((s) => s.query),
    ["apply", "apple"],
  );
});

test("SearchAutocomplete Engine: QueryIngestionBuffer batches writes until threshold or manual flush", () => {
  const t0 = 3_000_000;
  const service = new SearchAutoCompleteService({ k: 5, batchThreshold: 3, seedNowMs: t0 });

  const r1 = service.recordQuery("zebra lld", t0 + 100);
  assert.equal(r1.flushed, false);
  assert.equal(r1.pendingWrites, 1);
  assert.equal(service.getSuggestions("zeb", t0 + 100).suggestions.length, 0);

  const r2 = service.recordQuery("zebra lld", t0 + 200);
  assert.equal(r2.flushed, false);
  assert.equal(r2.pendingWrites, 2);

  // 3rd write triggers automatic flush
  const r3 = service.recordQuery("zebra lld", t0 + 300);
  assert.equal(r3.flushed, true);
  assert.equal(r3.pendingWrites, 0);

  const afterFlush = service.getSuggestions("zeb", t0 + 300);
  assert.equal(afterFlush.suggestions[0].query, "zebra lld");
  assert.equal(afterFlush.suggestions[0].frequency, 3);
});

test("SearchAutocomplete Engine: TimeDecayRankingStrategy lets recent searches overtake stale high-count queries", () => {
  const t0 = 4_000_000;
  const service = new SearchAutoCompleteService({ k: 5, batchThreshold: 1, seedNowMs: t0 });
  service.index.setRankingStrategy(new TimeDecayRankingStrategy(60_000), t0);

  // In DEFAULT_SEED_CORPUS at t0:
  // "system design" has freq 18 at t0 - 150s (decayed ~ 18 * 2^-2.5 ≈ 3.18)
  // "search autocomplete" has freq 14 at t0 - 8s (decayed ~ 14 * 2^-(8/60) ≈ 12.76)
  const res = service.getSuggestions("s", t0);
  assert.equal(res.suggestions[0].query, "search autocomplete");
});
