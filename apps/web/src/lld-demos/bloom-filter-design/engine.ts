export interface FunnelStrategy<T> {
  funnel(value: T): Uint8Array;
}

export class StringFunnelStrategy implements FunnelStrategy<string> {
  private readonly encoder = new TextEncoder();

  funnel(value: string): Uint8Array {
    return this.encoder.encode(value);
  }
}

export interface HashResult {
  indices: number[];
  hash1Hex: string;
  hash2Hex: string;
}

export interface HashingStrategy {
  hash(data: Uint8Array, kHashFunctions: number, bitArraySize: number): HashResult;
}

const MASK_64 = 0xffffffffffffffffn;
const C1_64 = 0x87c37b91114253d5n;
const C2_64 = 0x4cf5ad432745937fn;

function rotl64(x: bigint, r: number): bigint {
  const rb = BigInt(r);
  return ((x << rb) | (x >> (64n - rb))) & MASK_64;
}

function fmix64(k: bigint): bigint {
  let x = k & MASK_64;
  x ^= x >> 33n;
  x = (x * 0xff51afd7ed558ccdn) & MASK_64;
  x ^= x >> 33n;
  x = (x * 0xc4ceb9fe1a85ec53n) & MASK_64;
  x ^= x >> 33n;
  return x;
}

function readU64LE(data: Uint8Array, offset: number): bigint {
  let v = 0n;
  for (let i = 0; i < 8; i++) {
    v |= BigInt(data[offset + i]) << BigInt(i * 8);
  }
  return v;
}

/**
 * 128-bit MurmurHash3 (x64_128) producing two 64-bit halves (hash1, hash2)
 * for unbiased Double Hashing: h_i = (hash1 + i * hash2) & Long.MAX_VALUE % m
 */
export function murmur3_128(data: Uint8Array, seed: number = 0): { hash1: bigint; hash2: bigint } {
  const len = data.length;
  const nblocks = Math.floor(len / 16);
  let h1 = BigInt(seed) & MASK_64;
  let h2 = BigInt(seed) & MASK_64;

  for (let i = 0; i < nblocks; i++) {
    const offset = i * 16;
    let k1 = readU64LE(data, offset);
    let k2 = readU64LE(data, offset + 8);

    k1 = (k1 * C1_64) & MASK_64;
    k1 = rotl64(k1, 31);
    k1 = (k1 * C2_64) & MASK_64;
    h1 ^= k1;

    h1 = rotl64(h1, 27);
    h1 = (h1 + h2) & MASK_64;
    h1 = (h1 * 5n + 0x52dce729n) & MASK_64;

    k2 = (k2 * C2_64) & MASK_64;
    k2 = rotl64(k2, 33);
    k2 = (k2 * C1_64) & MASK_64;
    h2 ^= k2;

    h2 = rotl64(h2, 31);
    h2 = (h2 + h1) & MASK_64;
    h2 = (h2 * 5n + 0x38495ab5n) & MASK_64;
  }

  const tailOffset = nblocks * 16;
  const rem = len & 15;
  let k1 = 0n;
  let k2 = 0n;

  for (let i = rem - 1; i >= 0; i--) {
    const b = BigInt(data[tailOffset + i]);
    if (i >= 8) {
      k2 ^= b << BigInt((i - 8) * 8);
    } else {
      k1 ^= b << BigInt(i * 8);
    }
  }

  if (rem > 8) {
    k2 = (k2 * C2_64) & MASK_64;
    k2 = rotl64(k2, 33);
    k2 = (k2 * C1_64) & MASK_64;
    h2 ^= k2;
  }

  if (rem > 0) {
    k1 = (k1 * C1_64) & MASK_64;
    k1 = rotl64(k1, 31);
    k1 = (k1 * C2_64) & MASK_64;
    h1 ^= k1;
  }

  const lenBig = BigInt(len);
  h1 ^= lenBig;
  h2 ^= lenBig;

  h1 = (h1 + h2) & MASK_64;
  h2 = (h2 + h1) & MASK_64;

  h1 = fmix64(h1);
  h2 = fmix64(h2);

  h1 = (h1 + h2) & MASK_64;
  h2 = (h2 + h1) & MASK_64;

  return { hash1: h1, hash2: h2 };
}

/**
 * Mirrors MurmurHashingStrategy.java using double hashing over MurmurHash3 128-bit.
 */
export class MurmurHashingStrategy implements HashingStrategy {
  hash(data: Uint8Array, kHashFunctions: number, bitArraySize: number): HashResult {
    if (!data) {
      throw new Error('Data cannot be null');
    }
    if (bitArraySize <= 0 || kHashFunctions <= 0) {
      throw new Error('bitArraySize and kHashFunctions must be > 0');
    }

    const { hash1, hash2 } = murmur3_128(data);
    const mBig = BigInt(bitArraySize);
    const positiveMask = 0x7fffffffffffffffn;
    const indices: number[] = [];

    for (let i = 0; i < kHashFunctions; i++) {
      const combined = (hash1 + BigInt(i) * hash2) & MASK_64;
      const idx = Number((combined & positiveMask) % mBig);
      indices.push(idx);
    }

    return {
      indices,
      hash1Hex: hash1.toString(16).padStart(16, '0').slice(0, 8),
      hash2Hex: hash2.toString(16).padStart(16, '0').slice(0, 8),
    };
  }
}

/**
 * Mirrors BloomFilterConfig.java:
 *   m = ceil(-(n * ln(p)) / (ln(2)^2))
 *   k = max(1, round((m / n) * ln(2)))
 */
export class BloomFilterConfig {
  readonly expectedElements: number;
  readonly targetFpr: number;
  readonly bitArraySize: number;
  readonly kHashFunctions: number;

  constructor(expectedElements: number, targetFpr: number) {
    if (expectedElements <= 0) {
      throw new Error('Expected elements must be > 0');
    }
    if (targetFpr <= 0 || targetFpr >= 1) {
      throw new Error('Target false positive rate (p) must satisfy 0 < p < 1');
    }

    this.expectedElements = expectedElements;
    this.targetFpr = targetFpr;
    this.bitArraySize = Math.ceil((-1 * (expectedElements * Math.log(targetFpr))) / Math.pow(Math.log(2), 2));
    this.kHashFunctions = Math.max(1, Math.round((this.bitArraySize / expectedElements) * Math.log(2)));
  }
}

export interface AddKeyResult {
  indices: number[];
  newlySetBits: number;
  hash1Hex: string;
  hash2Hex: string;
}

export interface QueryKeyResult {
  probablyPresent: boolean;
  indices: number[];
  zeroIndices: number[];
  hash1Hex: string;
  hash2Hex: string;
}

/**
 * Mirrors DefaultBloomFilter.java with strategy injection.
 */
export class DefaultBloomFilter<T> {
  readonly config: BloomFilterConfig;
  private readonly funnelStrategy: FunnelStrategy<T>;
  private readonly hashingStrategy: HashingStrategy;
  private bits: boolean[];
  private _keysAdded = 0;

  constructor(
    config: BloomFilterConfig,
    funnelStrategy: FunnelStrategy<T>,
    hashingStrategy: HashingStrategy = new MurmurHashingStrategy(),
  ) {
    this.config = config;
    this.funnelStrategy = funnelStrategy;
    this.hashingStrategy = hashingStrategy;
    this.bits = new Array<boolean>(config.bitArraySize).fill(false);
  }

  get keysAdded(): number {
    return this._keysAdded;
  }

  get bitArraySize(): number {
    return this.config.bitArraySize;
  }

  get kHashFunctions(): number {
    return this.config.kHashFunctions;
  }

  getBits(): boolean[] {
    return [...this.bits];
  }

  getSetBitCount(): number {
    let count = 0;
    for (const bit of this.bits) {
      if (bit) count++;
    }
    return count;
  }

  /**
   * Theoretical FPR at current fill level: (1 - e^(-k * n_added / m))^k
   */
  getCurrentEstimatedFpr(): number {
    const m = this.config.bitArraySize;
    const k = this.config.kHashFunctions;
    if (this._keysAdded === 0) return 0;
    return Math.pow(1 - Math.exp((-k * this._keysAdded) / m), k);
  }

  addKey(key: T): AddKeyResult {
    const bytes = this.funnelStrategy.funnel(key);
    const { indices, hash1Hex, hash2Hex } = this.hashingStrategy.hash(
      bytes,
      this.config.kHashFunctions,
      this.config.bitArraySize,
    );

    let newlySetBits = 0;
    for (const idx of indices) {
      if (!this.bits[idx]) {
        this.bits[idx] = true;
        newlySetBits++;
      }
    }

    this._keysAdded++;
    return { indices, newlySetBits, hash1Hex, hash2Hex };
  }

  mightContain(key: T): QueryKeyResult {
    const bytes = this.funnelStrategy.funnel(key);
    const { indices, hash1Hex, hash2Hex } = this.hashingStrategy.hash(
      bytes,
      this.config.kHashFunctions,
      this.config.bitArraySize,
    );

    const zeroIndices: number[] = [];
    for (const idx of indices) {
      if (!this.bits[idx]) {
        zeroIndices.push(idx);
      }
    }

    return {
      probablyPresent: zeroIndices.length === 0,
      indices,
      zeroIndices,
      hash1Hex,
      hash2Hex,
    };
  }

  reset(): void {
    this.bits.fill(false);
    this._keysAdded = 0;
  }
}
