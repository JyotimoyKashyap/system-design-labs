import test from "node:test";
import assert from "node:assert/strict";
import { CacheEngine } from "../apps/web/src/lld-demos/cache-lld/engine.ts";

test("CacheEngine LRU: promotes hits to HEAD and evicts least recently used tail", () => {
  const cache = new CacheEngine({
    capacity: 3,
    policy: "LRU",
    seedEntries: [
      { key: "A", value: "1" },
      { key: "B", value: "2" },
      { key: "C", value: "3" },
    ],
  });

  // Order MRU -> LRU is C, B, A
  assert.deepEqual(cache.getSnapshot().lruOrder, ["C", "B", "A"]);
  assert.equal(cache.getSnapshot().evictionCandidate, "A");

  // Accessing A promotes it to HEAD; B becomes LRU victim
  const hit = cache.get("A");
  assert.equal(hit.value, "1");
  assert.deepEqual(hit.snapshot.lruOrder, ["A", "C", "B"]);
  assert.equal(hit.snapshot.evictionCandidate, "B");

  // Inserting D evicts B
  const snap = cache.put("D", "4");
  assert.equal(snap.lastEvictedKey, "B");
  assert.equal(snap.metrics.evictions, 1);
  assert.deepEqual(snap.lruOrder, ["D", "A", "C"]);
  assert.equal(cache.get("B").value, null);
  assert.equal(cache.getSnapshot().metrics.misses, 1);
});

test("CacheEngine LFU: evicts lowest frequency and breaks ties using LRU", () => {
  const cache = new CacheEngine({
    capacity: 3,
    policy: "LFU",
    seedEntries: [
      { key: "A", value: "1" },
      { key: "B", value: "2" },
      { key: "C", value: "3" },
    ],
  });

  // Boost A to freq 3, B to freq 2, leave C at freq 1
  cache.get("A");
  cache.get("A");
  cache.get("B");

  let snap = cache.getSnapshot();
  assert.equal(snap.minFreq, 1);
  assert.equal(snap.evictionCandidate, "C");

  // Inserting D evicts C (freq 1), D enters at freq 1
  snap = cache.put("D", "4");
  assert.equal(snap.lastEvictedKey, "C");

  // Bump D to freq 2 (now B and D share freq 2; B is LRU inside freq=2 bucket!)
  cache.get("D");
  snap = cache.getSnapshot();
  assert.equal(snap.minFreq, 2);
  assert.equal(snap.evictionCandidate, "B");

  // Inserting E evicts B via LRU tie-breaker
  snap = cache.put("E", "5");
  assert.equal(snap.lastEvictedKey, "B");
});

test("CacheEngine: remove clears entry and policy, and policy swap preserves keys", () => {
  const cache = new CacheEngine({
    capacity: 4,
    policy: "LRU",
    seedEntries: [
      { key: "k1", value: "v1" },
      { key: "k2", value: "v2" },
    ],
  });

  cache.remove("k1");
  assert.equal(cache.getSnapshot().mapSize, 1);
  assert.deepEqual(cache.getSnapshot().lruOrder, ["k2"]);

  const swapped = cache.setPolicy("LFU");
  assert.equal(swapped.policy, "LFU");
  assert.equal(swapped.lfuBuckets.length, 1);
  assert.deepEqual(swapped.lfuBuckets[0].keys, ["k2"]);
});

test("CacheEngine Async Mode: read ring buffer drops on overflow, write queue is lossless, worker drains & evicts", () => {
  const cache = new CacheEngine({
    capacity: 3,
    policy: "LRU",
    mode: "ASYNC",
    readQueueCapacity: 2,
    seedEntries: [
      { key: "A", value: "1" },
      { key: "B", value: "2" },
      { key: "C", value: "3" },
    ],
  });

  // Fire 3 reads into a ring buffer of capacity 2 -> 1 dropped
  cache.get("A");
  cache.get("B");
  cache.get("C");

  let snap = cache.getSnapshot();
  assert.equal(snap.readQueue.length, 2);
  assert.equal(snap.droppedReads, 1);

  // Writes stay lossless and allow temporary mapSize > capacity until worker drains
  snap = cache.put("D", "4");
  assert.equal(snap.mapSize, 4);
  assert.equal(snap.writeQueue.length, 1);
  assert.equal(snap.metrics.evictions, 0);

  // Drain worker processes reads + writes and enforces capacity
  snap = cache.drainQueues();
  assert.equal(snap.readQueue.length, 0);
  assert.equal(snap.writeQueue.length, 0);
  assert.equal(snap.mapSize, 3);
  assert.equal(snap.metrics.evictions, 1);
});

test("CacheEngine: capacity reduction evicts excess entries in DIRECT mode", () => {
  const cache = new CacheEngine({
    capacity: 4,
    policy: "LRU",
    seedEntries: [
      { key: "A", value: "1" },
      { key: "B", value: "2" },
      { key: "C", value: "3" },
      { key: "D", value: "4" },
    ],
  });

  const snap = cache.setCapacity(2);
  assert.equal(snap.mapSize, 2);
  assert.equal(snap.metrics.evictions, 2);
  assert.deepEqual(snap.lruOrder, ["D", "C"]);
});
