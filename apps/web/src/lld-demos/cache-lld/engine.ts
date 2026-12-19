export type PolicyType = 'LRU' | 'LFU';
export type CacheMode = 'DIRECT' | 'ASYNC';
export type CacheEventTone = 'neutral' | 'success' | 'warning' | 'error';

export interface CacheEntryView {
  key: string;
  value: string;
  freq: number;
  lastAccessSeq: number;
}

export interface FrequencyBucketView {
  freq: number;
  keys: string[]; // ordered MRU (head) -> LRU (tail)
}

export interface AsyncQueueEvent {
  id: number;
  kind: 'READ' | 'PUT' | 'REMOVE';
  key: string;
  value?: string;
}

export interface CacheLogEvent {
  id: number;
  action: string;
  detail: string;
  tone: CacheEventTone;
}

export interface CacheSnapshot {
  mode: CacheMode;
  policy: PolicyType;
  capacity: number;
  mapSize: number;
  entries: CacheEntryView[];
  lruOrder: string[]; // MRU (head) -> LRU (tail)
  lfuBuckets: FrequencyBucketView[];
  minFreq: number;
  evictionCandidate: string | null;
  lastTouchedKey: string | null;
  lastEvictedKey: string | null;
  readQueue: AsyncQueueEvent[];
  readQueueCapacity: number;
  droppedReads: number;
  writeQueue: AsyncQueueEvent[];
  events: CacheLogEvent[];
  metrics: {
    hits: number;
    misses: number;
    evictions: number;
    puts: number;
    hitRatePct: number;
  };
}

export interface CachePolicy {
  readonly type: PolicyType;
  onInsert(key: string): void;
  onAccess(key: string): void;
  onRemove(key: string): void;
  evict(): string | null;
  getFrequency(key: string): number;
  getLruOrder(): string[];
  getLfuBuckets(): FrequencyBucketView[];
  getMinFreq(): number;
  peekEvictionCandidate(): string | null;
  clear(): void;
}

/**
 * O(1)-style LRU policy maintaining MRU at index 0 (head) and LRU at the end (tail).
 */
export class LRUCachePolicy implements CachePolicy {
  readonly type: PolicyType = 'LRU';
  private order: string[] = [];

  onInsert(key: string): void {
    this.order = [key, ...this.order.filter((k) => k !== key)];
  }

  onAccess(key: string): void {
    const idx = this.order.indexOf(key);
    if (idx === -1) return;
    this.order.splice(idx, 1);
    this.order.unshift(key);
  }

  onRemove(key: string): void {
    this.order = this.order.filter((k) => k !== key);
  }

  evict(): string | null {
    if (this.order.length === 0) return null;
    return this.order.pop() ?? null;
  }

  getFrequency(_key: string): number {
    return 1;
  }

  getLruOrder(): string[] {
    return [...this.order];
  }

  getLfuBuckets(): FrequencyBucketView[] {
    return [];
  }

  getMinFreq(): number {
    return 0;
  }

  peekEvictionCandidate(): string | null {
    return this.order.length > 0 ? this.order[this.order.length - 1] : null;
  }

  clear(): void {
    this.order = [];
  }
}

/**
 * LFU policy with LRU tie-breaker inside each frequency bucket.
 * Head (index 0) is MRU within a frequency; tail (last) is LRU and evicted first at minFreq.
 */
export class LFUCachePolicy implements CachePolicy {
  readonly type: PolicyType = 'LFU';
  private keyFreq = new Map<string, number>();
  private buckets = new Map<number, string[]>();
  private minFreq = 0;

  private addToBucket(freq: number, key: string): void {
    const list = this.buckets.get(freq) ?? [];
    list.unshift(key);
    this.buckets.set(freq, list);
  }

  private removeFromBucket(freq: number, key: string): void {
    const list = this.buckets.get(freq);
    if (!list) return;
    const next = list.filter((k) => k !== key);
    if (next.length === 0) {
      this.buckets.delete(freq);
    } else {
      this.buckets.set(freq, next);
    }
  }

  private recomputeMinFreq(): void {
    if (this.buckets.size === 0) {
      this.minFreq = 0;
      return;
    }
    this.minFreq = Math.min(...this.buckets.keys());
  }

  onInsert(key: string): void {
    if (this.keyFreq.has(key)) {
      this.onAccess(key);
      return;
    }
    this.keyFreq.set(key, 1);
    this.addToBucket(1, key);
    this.minFreq = 1;
  }

  onAccess(key: string): void {
    const freq = this.keyFreq.get(key);
    if (freq === undefined) return;
    this.removeFromBucket(freq, key);
    const nextFreq = freq + 1;
    this.keyFreq.set(key, nextFreq);
    this.addToBucket(nextFreq, key);
    if (freq === this.minFreq && !this.buckets.has(freq)) {
      this.minFreq = nextFreq;
    }
  }

  onRemove(key: string): void {
    const freq = this.keyFreq.get(key);
    if (freq === undefined) return;
    this.keyFreq.delete(key);
    this.removeFromBucket(freq, key);
    this.recomputeMinFreq();
  }

  evict(): string | null {
    const victimBucket = this.buckets.get(this.minFreq);
    if (!victimBucket || victimBucket.length === 0) return null;
    const victim = victimBucket.pop()!;
    if (victimBucket.length === 0) {
      this.buckets.delete(this.minFreq);
    }
    this.keyFreq.delete(victim);
    this.recomputeMinFreq();
    return victim;
  }

  getFrequency(key: string): number {
    return this.keyFreq.get(key) ?? 0;
  }

  getLruOrder(): string[] {
    return this.getLfuBuckets().flatMap((b) => b.keys);
  }

  getLfuBuckets(): FrequencyBucketView[] {
    return Array.from(this.buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([freq, keys]) => ({ freq, keys: [...keys] }));
  }

  getMinFreq(): number {
    return this.minFreq;
  }

  peekEvictionCandidate(): string | null {
    const bucket = this.buckets.get(this.minFreq);
    if (!bucket || bucket.length === 0) return null;
    return bucket[bucket.length - 1];
  }

  clear(): void {
    this.keyFreq.clear();
    this.buckets.clear();
    this.minFreq = 0;
  }
}

export function createPolicy(type: PolicyType): CachePolicy {
  return type === 'LFU' ? new LFUCachePolicy() : new LRUCachePolicy();
}

export interface CacheEngineOptions {
  capacity?: number;
  policy?: PolicyType;
  mode?: CacheMode;
  readQueueCapacity?: number;
  seedEntries?: Array<{ key: string; value: string }>;
}

const DEFAULT_READ_QUEUE_CAPACITY = 4;
const MAX_EVENTS = 40;

export class CacheEngine {
  private mode: CacheMode;
  private capacity: number;
  private policy: CachePolicy;
  private map = new Map<string, string>();
  private accessSeqMap = new Map<string, number>();

  private readQueue: AsyncQueueEvent[] = [];
  private writeQueue: AsyncQueueEvent[] = [];
  private readonly readQueueCapacity: number;
  private droppedReads = 0;

  private events: CacheLogEvent[] = [];
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private puts = 0;

  private lastTouchedKey: string | null = null;
  private lastEvictedKey: string | null = null;
  private seq = 1;
  private queueSeq = 1;
  private eventSeq = 1;

  constructor(options: CacheEngineOptions = {}) {
    this.capacity = Math.max(1, options.capacity ?? 4);
    this.policy = createPolicy(options.policy ?? 'LRU');
    this.mode = options.mode ?? 'DIRECT';
    this.readQueueCapacity = Math.max(1, options.readQueueCapacity ?? DEFAULT_READ_QUEUE_CAPACITY);

    const seeds = options.seedEntries ?? [
      { key: 'user:1', value: 'Ananya' },
      { key: 'cfg:db', value: 'pg-prod' },
      { key: 'tok:a9', value: 'active' },
    ];
    for (const item of seeds) {
      this.map.set(item.key, item.value);
      this.accessSeqMap.set(item.key, this.seq++);
      this.policy.onInsert(item.key);
    }
  }

  private log(action: string, detail: string, tone: CacheEventTone = 'neutral'): void {
    this.events.unshift({ id: this.eventSeq++, action, detail, tone });
    if (this.events.length > MAX_EVENTS) {
      this.events.length = MAX_EVENTS;
    }
  }

  private enforceCapacity(targetMax = this.capacity): string[] {
    const evicted: string[] = [];
    while (this.map.size > targetMax) {
      const victim = this.policy.evict();
      if (!victim) break;
      if (this.map.has(victim)) {
        this.map.delete(victim);
        this.accessSeqMap.delete(victim);
        this.evictions += 1;
        this.lastEvictedKey = victim;
        evicted.push(victim);
        this.log('EVICT', `${this.policy.type} evicted "${victim}" (capacity ${this.capacity})`, 'error');
      }
    }
    return evicted;
  }

  private evictOneForInsert(): string | null {
    const victim = this.policy.evict();
    if (!victim) return null;
    if (this.map.has(victim)) {
      this.map.delete(victim);
      this.accessSeqMap.delete(victim);
      this.evictions += 1;
      this.lastEvictedKey = victim;
      this.log('EVICT', `${this.policy.type} evicted "${victim}" (capacity ${this.capacity})`, 'error');
      return victim;
    }
    return null;
  }

  put(rawKey: string, rawValue: string): CacheSnapshot {
    const key = rawKey.trim();
    const value = rawValue.trim() || 'ok';
    if (!key) {
      throw new Error('Key cannot be empty.');
    }

    this.puts += 1;
    this.lastTouchedKey = key;
    this.lastEvictedKey = null;
    const existed = this.map.has(key);

    if (this.mode === 'ASYNC') {
      // Fast Zone updates ConcurrentHashMap immediately; Write Queue is strictly lossless.
      this.map.set(key, value);
      this.accessSeqMap.set(key, this.seq++);
      this.writeQueue.push({ id: this.queueSeq++, kind: 'PUT', key, value });
      this.log(
        'PUT (ASYNC)',
        `Map["${key}"]="${value}" · queued lossless WriteEvent (drain to update ${this.policy.type}/evict)`,
        'neutral',
      );
      return this.getSnapshot();
    }

    if (existed) {
      this.map.set(key, value);
      this.accessSeqMap.set(key, this.seq++);
      this.policy.onAccess(key);
      this.log('PUT (UPDATE)', `Updated "${key}"="${value}" and refreshed ${this.policy.type} position`, 'success');
    } else {
      // Evict BEFORE inserting so LFU never evicts the newly inserted freq=1 key itself.
      while (this.map.size >= this.capacity) {
        const evicted = this.evictOneForInsert();
        if (!evicted) break;
      }
      this.map.set(key, value);
      this.accessSeqMap.set(key, this.seq++);
      this.policy.onInsert(key);
      this.log('PUT (INSERT)', `Inserted "${key}"="${value}"`, 'success');
    }
    return this.getSnapshot();
  }

  get(rawKey: string): { value: string | null; snapshot: CacheSnapshot } {
    const key = rawKey.trim();
    if (!key) {
      throw new Error('Key cannot be empty.');
    }

    this.lastTouchedKey = key;
    this.lastEvictedKey = null;
    const found = this.map.get(key);

    if (found === undefined) {
      this.misses += 1;
      this.log('GET (MISS)', `"${key}" → Optional.empty()`, 'warning');
      return { value: null, snapshot: this.getSnapshot() };
    }

    this.hits += 1;
    this.accessSeqMap.set(key, this.seq++);

    if (this.mode === 'ASYNC') {
      if (this.readQueue.length >= this.readQueueCapacity) {
        this.droppedReads += 1;
        this.log(
          'DROP READ',
          `HIT "${key}"="${found}" · Read ring buffer full (${this.readQueueCapacity}/${this.readQueueCapacity}) — dropped ReadEvent`,
          'warning',
        );
      } else {
        this.readQueue.push({ id: this.queueSeq++, kind: 'READ', key });
        this.log(
          'GET (ASYNC)',
          `HIT "${key}"="${found}" · fired ReadEvent into ring buffer`,
          'success',
        );
      }
      return { value: found, snapshot: this.getSnapshot() };
    }

    this.policy.onAccess(key);
    const freqNote = this.policy.type === 'LFU' ? ` (freq=${this.policy.getFrequency(key)})` : ' (moved to HEAD)';
    this.log('GET (HIT)', `"${key}" → "${found}"${freqNote}`, 'success');
    return { value: found, snapshot: this.getSnapshot() };
  }

  remove(rawKey: string): CacheSnapshot {
    const key = rawKey.trim();
    if (!key || !this.map.has(key)) {
      this.log('REMOVE', `Key "${key}" not present`, 'warning');
      return this.getSnapshot();
    }

    this.map.delete(key);
    this.accessSeqMap.delete(key);
    this.lastTouchedKey = key;
    this.lastEvictedKey = null;

    if (this.mode === 'ASYNC') {
      this.writeQueue.push({ id: this.queueSeq++, kind: 'REMOVE', key });
      this.log('REMOVE (ASYNC)', `Deleted "${key}" from map · queued lossless WriteEvent`, 'neutral');
      return this.getSnapshot();
    }

    this.policy.onRemove(key);
    this.log('REMOVE', `Removed "${key}" from map and ${this.policy.type} policy`, 'neutral');
    return this.getSnapshot();
  }

  /**
   * Maintenance Worker (Caffeine-style Slow Zone):
   * 1) Drain lossy Read Queue
   * 2) Drain strict Write Queue
   * 3) Enforce capacity via policy.evict()
   */
  drainQueues(): CacheSnapshot {
    const reads = this.readQueue.splice(0, this.readQueue.length);
    const writes = this.writeQueue.splice(0, this.writeQueue.length);

    if (reads.length === 0 && writes.length === 0 && this.map.size <= this.capacity) {
      this.log('DRAIN', 'Queues already empty — worker idle', 'neutral');
      return this.getSnapshot();
    }

    for (const ev of reads) {
      if (this.map.has(ev.key)) {
        this.policy.onAccess(ev.key);
      }
    }

    const evicted: string[] = [];
    for (const ev of writes) {
      if (ev.kind === 'REMOVE') {
        this.policy.onRemove(ev.key);
      } else if (ev.kind === 'PUT') {
        if (this.map.has(ev.key)) {
          while (this.map.size > this.capacity) {
            const victim = this.evictOneForInsert();
            if (!victim) break;
            evicted.push(victim);
          }
          if (this.map.has(ev.key)) {
            this.policy.onInsert(ev.key);
          }
        }
      }
    }

    evicted.push(...this.enforceCapacity());
    this.log(
      'DRAIN',
      `Worker processed ${reads.length} read + ${writes.length} write event(s)` +
        (evicted.length > 0 ? ` · evicted [${evicted.join(', ')}]` : ''),
      evicted.length > 0 ? 'warning' : 'success',
    );
    return this.getSnapshot();
  }

  setPolicy(nextPolicy: PolicyType): CacheSnapshot {
    if (this.policy.type === nextPolicy) return this.getSnapshot();
    // Flush pending async events before swapping policy so structures stay consistent
    if (this.readQueue.length > 0 || this.writeQueue.length > 0) {
      this.drainQueues();
    }
    const existingKeys = this.policy.getLruOrder();
    this.policy = createPolicy(nextPolicy);
    // Re-insert in reverse order so previously MRU keys remain near HEAD
    for (let i = existingKeys.length - 1; i >= 0; i--) {
      if (this.map.has(existingKeys[i])) {
        this.policy.onInsert(existingKeys[i]);
      }
    }
    this.lastEvictedKey = null;
    this.log('POLICY', `Swapped CachePolicy strategy to ${nextPolicy}`, 'neutral');
    return this.getSnapshot();
  }

  setMode(nextMode: CacheMode): CacheSnapshot {
    if (this.mode === nextMode) return this.getSnapshot();
    if (nextMode === 'DIRECT' && (this.readQueue.length > 0 || this.writeQueue.length > 0)) {
      this.drainQueues();
    }
    this.mode = nextMode;
    this.log(
      'MODE',
      nextMode === 'ASYNC'
        ? 'Switched to Caffeine-style Async Event Sourcing (Fast Zone + Queues + Worker)'
        : 'Switched to Direct Policy mode (synchronous lock updates)',
      'neutral',
    );
    return this.getSnapshot();
  }

  setCapacity(nextCap: number): CacheSnapshot {
    const clamped = Math.max(2, Math.min(6, Math.round(nextCap)));
    this.capacity = clamped;
    this.log('CAPACITY', `Set cache capacity to ${clamped}`, 'neutral');
    if (this.mode === 'DIRECT') {
      this.enforceCapacity();
    }
    return this.getSnapshot();
  }

  getSnapshot(): CacheSnapshot {
    const totalReads = this.hits + this.misses;
    const hitRatePct = totalReads === 0 ? 0 : Math.round((this.hits / totalReads) * 100);
    const entries: CacheEntryView[] = Array.from(this.map.entries()).map(([key, value]) => ({
      key,
      value,
      freq: this.policy.getFrequency(key),
      lastAccessSeq: this.accessSeqMap.get(key) ?? 0,
    }));

    return {
      mode: this.mode,
      policy: this.policy.type,
      capacity: this.capacity,
      mapSize: this.map.size,
      entries,
      lruOrder: this.policy.getLruOrder(),
      lfuBuckets: this.policy.getLfuBuckets(),
      minFreq: this.policy.getMinFreq(),
      evictionCandidate: this.policy.peekEvictionCandidate(),
      lastTouchedKey: this.lastTouchedKey,
      lastEvictedKey: this.lastEvictedKey,
      readQueue: this.readQueue.map((e) => ({ ...e })),
      readQueueCapacity: this.readQueueCapacity,
      droppedReads: this.droppedReads,
      writeQueue: this.writeQueue.map((e) => ({ ...e })),
      events: this.events.map((e) => ({ ...e })),
      metrics: {
        hits: this.hits,
        misses: this.misses,
        evictions: this.evictions,
        puts: this.puts,
        hitRatePct,
      },
    };
  }
}
