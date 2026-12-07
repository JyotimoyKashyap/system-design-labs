export type RankingMode = 'frequency' | 'time-decay';

export const MAX_QUERY_LENGTH = 20;
export const DEFAULT_TOP_K = 5;
export const VALID_QUERY_REGEX = /^[a-z ]+$/;

export interface QueryMetadata {
  query: string;
  frequency: number;
  lastSearchedTimestampMs: number;
}

export interface SuggestionItem {
  query: string;
  score: number;
  frequency: number;
  lastSearchedTimestampMs: number;
}

export interface SearchResult {
  prefix: string;
  valid: boolean;
  pathChars: string[];
  suggestions: SuggestionItem[];
}

export interface RankingStrategy {
  readonly mode: RankingMode;
  calculateScore(metadata: QueryMetadata, nowMs: number): number;
}

export class FrequencyRankingStrategy implements RankingStrategy {
  readonly mode: RankingMode = 'frequency';

  calculateScore(metadata: QueryMetadata): number {
    return metadata.frequency;
  }
}

export class TimeDecayRankingStrategy implements RankingStrategy {
  readonly mode: RankingMode = 'time-decay';
  private readonly lambda: number;

  constructor(halfLifeMs: number = 60_000) {
    if (halfLifeMs <= 0) {
      throw new Error('Half-life must be strictly positive');
    }
    this.lambda = Math.log(2) / halfLifeMs;
  }

  calculateScore(metadata: QueryMetadata, nowMs: number): number {
    if (metadata.frequency === 0) return 0;
    const elapsedMs = Math.max(0, nowMs - metadata.lastSearchedTimestampMs);
    return metadata.frequency * Math.exp(-this.lambda * elapsedMs);
  }
}

function compareSuggestions(a: SuggestionItem, b: SuggestionItem): number {
  const diff = b.score - a.score;
  if (Math.abs(diff) > 1e-6) {
    return diff;
  }
  return a.query.localeCompare(b.query);
}

export function isValidQuery(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const normalized = raw.toLowerCase();
  if (normalized.length < 1 || normalized.length > MAX_QUERY_LENGTH) return false;
  return VALID_QUERY_REGEX.test(normalized);
}

class TrieNode {
  children = new Map<string, TrieNode>();
  isEnd = false;
  frequency = 0;
  lastSearchedTimestampMs = 0;
  topK: SuggestionItem[] = [];

  updateTopK(item: SuggestionItem, k: number): void {
    const existingIdx = this.topK.findIndex((s) => s.query === item.query);
    if (existingIdx >= 0) {
      this.topK[existingIdx] = item;
    } else {
      this.topK.push(item);
    }
    this.topK.sort(compareSuggestions);
    if (this.topK.length > k) {
      this.topK.length = k;
    }
  }
}

export class TrieAutoCompleteIndex {
  private readonly k: number;
  private root = new TrieNode();
  private readonly records = new Map<string, QueryMetadata>();
  private rankingStrategy: RankingStrategy;

  constructor(options: { k?: number; rankingStrategy?: RankingStrategy } = {}) {
    this.k = options.k ?? DEFAULT_TOP_K;
    this.rankingStrategy = options.rankingStrategy ?? new FrequencyRankingStrategy();
  }

  getTopKLimit(): number {
    return this.k;
  }

  getRankingMode(): RankingMode {
    return this.rankingStrategy.mode;
  }

  setRankingStrategy(strategy: RankingStrategy, nowMs: number = Date.now()): void {
    this.rankingStrategy = strategy;
    this.rebuildFromRecords(nowMs);
  }

  recomputeScores(nowMs: number = Date.now()): void {
    this.rebuildFromRecords(nowMs);
  }

  search(prefix: string, nowMs: number = Date.now()): SearchResult {
    const normalized = prefix.toLowerCase();
    if (!isValidQuery(normalized)) {
      return { prefix: normalized, valid: false, pathChars: [], suggestions: [] };
    }

    if (this.rankingStrategy.mode === 'time-decay') {
      // Refresh time-decayed scores on read so elapsed virtual time is reflected accurately
      this.rebuildFromRecords(nowMs);
    }

    let node: TrieNode | undefined = this.root;
    const pathChars: string[] = [];

    for (const ch of normalized) {
      node = node.children.get(ch);
      if (!node) {
        return { prefix: normalized, valid: true, pathChars, suggestions: [] };
      }
      pathChars.push(ch);
    }

    return {
      prefix: normalized,
      valid: true,
      pathChars,
      suggestions: node.topK.map((item) => ({ ...item })),
    };
  }

  insertBatch(batch: Map<string, number> | Record<string, number>, nowMs: number = Date.now()): number {
    const entries = batch instanceof Map ? Array.from(batch.entries()) : Object.entries(batch);
    let insertedCount = 0;

    for (const [rawQuery, delta] of entries) {
      const query = rawQuery.toLowerCase().trim();
      if (!isValidQuery(query) || delta <= 0) continue;

      const prev = this.records.get(query);
      const nextMeta: QueryMetadata = {
        query,
        frequency: (prev?.frequency ?? 0) + delta,
        lastSearchedTimestampMs: nowMs,
      };
      this.records.set(query, nextMeta);
      this.insertRecordIntoTrie(this.root, nextMeta, nowMs);
      insertedCount++;
    }

    return insertedCount;
  }

  seedRecords(seeds: QueryMetadata[], nowMs: number = Date.now()): void {
    for (const seed of seeds) {
      const query = seed.query.toLowerCase().trim();
      if (!isValidQuery(query) || seed.frequency <= 0) continue;
      this.records.set(query, {
        query,
        frequency: seed.frequency,
        lastSearchedTimestampMs: seed.lastSearchedTimestampMs,
      });
    }
    this.rebuildFromRecords(nowMs);
  }

  getGlobalTopK(nowMs: number = Date.now()): SuggestionItem[] {
    if (this.rankingStrategy.mode === 'time-decay') {
      this.rebuildFromRecords(nowMs);
    }
    return this.root.topK.map((item) => ({ ...item }));
  }

  getTotalUniqueQueries(): number {
    return this.records.size;
  }

  private rebuildFromRecords(nowMs: number): void {
    const freshRoot = new TrieNode();
    for (const meta of this.records.values()) {
      this.insertRecordIntoTrie(freshRoot, meta, nowMs);
    }
    this.root = freshRoot;
  }

  private insertRecordIntoTrie(targetRoot: TrieNode, meta: QueryMetadata, nowMs: number): void {
    const path: TrieNode[] = [targetRoot];
    let node = targetRoot;

    for (const ch of meta.query) {
      let child = node.children.get(ch);
      if (!child) {
        child = new TrieNode();
        node.children.set(ch, child);
      }
      node = child;
      path.push(node);
    }

    node.isEnd = true;
    node.frequency = meta.frequency;
    node.lastSearchedTimestampMs = meta.lastSearchedTimestampMs;

    const scored: SuggestionItem = {
      query: meta.query,
      frequency: meta.frequency,
      lastSearchedTimestampMs: meta.lastSearchedTimestampMs,
      score: this.rankingStrategy.calculateScore(meta, nowMs),
    };

    for (const ancestor of path) {
      ancestor.updateTopK(scored, this.k);
    }
  }
}

export class QueryIngestionBuffer {
  private readonly buffer = new Map<string, number>();
  private batchThreshold: number;
  private totalBufferedWrites = 0;

  constructor(batchThreshold: number = 1) {
    this.batchThreshold = Math.max(1, batchThreshold);
  }

  setBatchThreshold(threshold: number): void {
    this.batchThreshold = Math.max(1, threshold);
  }

  getBatchThreshold(): number {
    return this.batchThreshold;
  }

  record(query: string): { flushedImmediately: boolean; bufferedCount: number } {
    const normalized = query.toLowerCase().trim();
    if (!isValidQuery(normalized)) {
      return { flushedImmediately: false, bufferedCount: this.totalBufferedWrites };
    }
    this.buffer.set(normalized, (this.buffer.get(normalized) ?? 0) + 1);
    this.totalBufferedWrites++;
    return {
      flushedImmediately: this.totalBufferedWrites >= this.batchThreshold,
      bufferedCount: this.totalBufferedWrites,
    };
  }

  drain(): Map<string, number> {
    const snapshot = new Map(this.buffer);
    this.buffer.clear();
    this.totalBufferedWrites = 0;
    return snapshot;
  }

  getPendingEntries(): Array<{ query: string; count: number }> {
    return Array.from(this.buffer.entries()).map(([query, count]) => ({ query, count }));
  }

  getPendingWriteCount(): number {
    return this.totalBufferedWrites;
  }
}

export const DEFAULT_SEED_CORPUS = (nowMs: number): QueryMetadata[] => [
  { query: 'system design', frequency: 18, lastSearchedTimestampMs: nowMs - 150_000 },
  { query: 'system design book', frequency: 11, lastSearchedTimestampMs: nowMs - 110_000 },
  { query: 'search autocomplete', frequency: 14, lastSearchedTimestampMs: nowMs - 8_000 },
  { query: 'search engine', frequency: 7, lastSearchedTimestampMs: nowMs - 45_000 },
  { query: 'splitwise lld', frequency: 9, lastSearchedTimestampMs: nowMs - 20_000 },
  { query: 'redis cache', frequency: 16, lastSearchedTimestampMs: nowMs - 95_000 },
  { query: 'rate limiter', frequency: 12, lastSearchedTimestampMs: nowMs - 15_000 },
  { query: 'raft consensus', frequency: 8, lastSearchedTimestampMs: nowMs - 60_000 },
  { query: 'apache kafka', frequency: 13, lastSearchedTimestampMs: nowMs - 70_000 },
  { query: 'api gateway', frequency: 10, lastSearchedTimestampMs: nowMs - 30_000 },
  { query: 'apple', frequency: 6, lastSearchedTimestampMs: nowMs - 40_000 },
  { query: 'apply', frequency: 6, lastSearchedTimestampMs: nowMs - 40_000 },
];

export class SearchAutoCompleteService {
  readonly index: TrieAutoCompleteIndex;
  readonly ingestionBuffer: QueryIngestionBuffer;

  constructor(options: { k?: number; batchThreshold?: number; seedNowMs?: number } = {}) {
    this.index = new TrieAutoCompleteIndex({ k: options.k ?? DEFAULT_TOP_K });
    this.ingestionBuffer = new QueryIngestionBuffer(options.batchThreshold ?? 1);
    const seedNow = options.seedNowMs ?? Date.now();
    this.index.seedRecords(DEFAULT_SEED_CORPUS(seedNow), seedNow);
  }

  getSuggestions(prefix: string, nowMs: number = Date.now()): SearchResult {
    return this.index.search(prefix, nowMs);
  }

  recordQuery(
    query: string,
    nowMs: number = Date.now(),
  ): { accepted: boolean; flushed: boolean; pendingWrites: number; normalized: string } {
    const normalized = query.toLowerCase().trim();
    if (!isValidQuery(normalized)) {
      return {
        accepted: false,
        flushed: false,
        pendingWrites: this.ingestionBuffer.getPendingWriteCount(),
        normalized,
      };
    }

    const { flushedImmediately, bufferedCount } = this.ingestionBuffer.record(normalized);
    if (flushedImmediately) {
      this.flush(nowMs);
      return { accepted: true, flushed: true, pendingWrites: 0, normalized };
    }

    return { accepted: true, flushed: false, pendingWrites: bufferedCount, normalized };
  }

  flush(nowMs: number = Date.now()): number {
    const batch = this.ingestionBuffer.drain();
    if (batch.size === 0) return 0;
    return this.index.insertBatch(batch, nowMs);
  }
}
