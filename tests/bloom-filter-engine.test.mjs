import test from "node:test";
import assert from "node:assert/strict";
import {
  BloomFilterConfig,
  DefaultBloomFilter,
  MurmurHashingStrategy,
  StringFunnelStrategy,
} from "../apps/web/src/lld-demos/bloom-filter-design/engine.ts";

test("BloomFilterConfig: Computes optimal m and k and validates inputs", () => {
  const cfg = new BloomFilterConfig(15, 0.05);
  // m = ceil(-(15 * ln(0.05)) / (ln(2)^2)) = ceil(93.53...) = 94
  assert.equal(cfg.bitArraySize, 94);
  // k = round((94 / 15) * ln(2)) = round(4.34...) = 4
  assert.equal(cfg.kHashFunctions, 4);

  assert.throws(() => new BloomFilterConfig(0, 0.05));
  assert.throws(() => new BloomFilterConfig(10, 0));
  assert.throws(() => new BloomFilterConfig(10, 1));
});

test("MurmurHashingStrategy: Produces deterministic k indices within [0, m)", () => {
  const funnel = new StringFunnelStrategy();
  const hasher = new MurmurHashingStrategy();
  const bytes = funnel.funnel("kafka-partition-0");

  const r1 = hasher.hash(bytes, 5, 128);
  const r2 = hasher.hash(bytes, 5, 128);

  assert.equal(r1.indices.length, 5);
  assert.deepEqual(r1.indices, r2.indices);
  for (const idx of r1.indices) {
    assert.ok(idx >= 0 && idx < 128, `Bit index ${idx} out of range [0, 128)`);
  }
});

test("DefaultBloomFilter: Guarantees zero false negatives and resets cleanly", () => {
  const config = new BloomFilterConfig(50, 0.01);
  const filter = new DefaultBloomFilter(
    config,
    new StringFunnelStrategy(),
    new MurmurHashingStrategy(),
  );

  const keys = Array.from({ length: 40 }, (_, i) => `item_${i}`);
  for (const k of keys) {
    filter.addKey(k);
  }

  assert.equal(filter.keysAdded, 40);
  for (const k of keys) {
    const query = filter.mightContain(k);
    assert.equal(query.probablyPresent, true, `False negative for inserted key '${k}'`);
    assert.equal(query.zeroIndices.length, 0);
  }

  filter.reset();
  assert.equal(filter.keysAdded, 0);
  assert.equal(filter.getSetBitCount(), 0);
  assert.equal(filter.mightContain("item_0").probablyPresent, false);
});
