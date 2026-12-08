import { useMemo, useRef, useState } from 'react';
import { badgeVariants, Button, filterTabVariants, Input, Panel, tagVariants } from '@repo/ui';
import { ArrowUpRight, Clock, Database, Layers, Search, Send } from 'lucide-react';
import type { LldDemoComponentProps } from '../../components/LldDemoShell';
import {
  FrequencyRankingStrategy,
  MAX_QUERY_LENGTH,
  SearchAutoCompleteService,
  TimeDecayRankingStrategy,
  isValidQuery,
  type RankingMode,
} from './engine';

const QUICK_PREFIXES = ['s', 'sys', 'ra', 'app'] as const;
const TIME_DECAY_HALF_LIFE_MS = 60_000;

export default function SearchAutocompleteDemo({ onStatus }: LldDemoComponentProps) {
  const initialNowRef = useRef<number>(Date.now());
  const serviceRef = useRef<SearchAutoCompleteService | null>(null);
  if (!serviceRef.current) {
    serviceRef.current = new SearchAutoCompleteService({
      k: 5,
      batchThreshold: 1,
      seedNowMs: initialNowRef.current,
    });
  }
  const service = serviceRef.current;

  const [queryInput, setQueryInput] = useState<string>('s');
  const [rankingMode, setRankingMode] = useState<RankingMode>('frequency');
  const [batchMode, setBatchMode] = useState<boolean>(false);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [version, setVersion] = useState<number>(0);

  const virtualNow = initialNowRef.current + clockOffsetMs;

  const searchResult = useMemo(() => {
    void version;
    return service.getSuggestions(queryInput.trimStart(), virtualNow);
  }, [queryInput, service, version, virtualNow]);

  const globalTopK = useMemo(() => {
    void version;
    return service.index.getGlobalTopK(virtualNow);
  }, [service, version, virtualNow]);

  const pendingEntries = useMemo(() => {
    void version;
    return service.ingestionBuffer.getPendingEntries();
  }, [service, version]);

  const pendingCount = service.ingestionBuffer.getPendingWriteCount();
  const displayItems = queryInput.trim().length > 0 ? searchResult.suggestions : globalTopK;
  const maxScore = Math.max(1, ...displayItems.map((i) => i.score));

  const handleRankingChange = (mode: RankingMode) => {
    const now = initialNowRef.current + clockOffsetMs;
    setRankingMode(mode);
    service.index.setRankingStrategy(
      mode === 'frequency'
        ? new FrequencyRankingStrategy()
        : new TimeDecayRankingStrategy(TIME_DECAY_HALF_LIFE_MS),
      now,
    );
    setVersion((v) => v + 1);
    onStatus?.({
      tone: 'neutral',
      message:
        mode === 'frequency'
          ? 'RANKING · Switched to FrequencyRankingStrategy (cumulative count, alphabetical ties)'
          : 'RANKING · Switched to TimeDecayRankingStrategy (60s half-life favoring recent searches)',
    });
  };

  const handleBatchToggle = (enabled: boolean) => {
    setBatchMode(enabled);
    service.ingestionBuffer.setBatchThreshold(enabled ? 3 : 1);
    if (!enabled && service.ingestionBuffer.getPendingWriteCount() > 0) {
      const flushed = service.flush(initialNowRef.current + clockOffsetMs);
      setVersion((v) => v + 1);
      onStatus?.({
        tone: 'neutral',
        message: `WRITE MODE · Switched to Instant Flush and committed ${flushed} buffered query group(s)`,
      });
      return;
    }
    setVersion((v) => v + 1);
    onStatus?.({
      tone: 'neutral',
      message: enabled
        ? 'WRITE MODE · Batch Buffer (threshold=3) — committed searches queue in QueryIngestionBuffer'
        : 'WRITE MODE · Instant Flush — committed searches update Trie top-K immediately',
    });
  };

  const commitSearch = (rawQuery: string) => {
    const trimmed = rawQuery.trim().toLowerCase();
    const now = initialNowRef.current + clockOffsetMs;

    if (!isValidQuery(trimmed)) {
      onStatus?.({
        tone: 'error',
        message: `REJECTED · "${rawQuery}" violates MVP constraints (only a-z and spaces, 1–${MAX_QUERY_LENGTH} chars)`,
      });
      return;
    }

    const res = service.recordQuery(trimmed, now);
    setQueryInput(trimmed);
    setVersion((v) => v + 1);

    if (res.flushed) {
      onStatus?.({
        tone: 'success',
        message: `SEARCH COMMITTED · "${res.normalized}" flushed into Trie index & re-ranked ancestors`,
      });
    } else {
      onStatus?.({
        tone: 'warning',
        message: `BUFFERED · "${res.normalized}" queued in QueryIngestionBuffer (${res.pendingWrites}/3 before auto-flush)`,
      });
    }
  };

  const handleManualFlush = () => {
    const now = initialNowRef.current + clockOffsetMs;
    const count = service.flush(now);
    setVersion((v) => v + 1);
    onStatus?.({
      tone: 'success',
      message: `FLUSHED · Applied ${count} buffered query group(s) via Copy-on-Write Trie swap`,
    });
  };

  const handleAdvanceClock = () => {
    setClockOffsetMs((prev) => prev + TIME_DECAY_HALF_LIFE_MS);
    setVersion((v) => v + 1);
    onStatus?.({
      tone: 'neutral',
      message: 'CLOCK +60s · Exponential time decay applied across all query scores',
    });
  };

  const renderHighlightedMatch = (text: string, prefix: string) => {
    const cleanPrefix = prefix.trim().toLowerCase();
    if (!cleanPrefix || !text.startsWith(cleanPrefix)) {
      return <span>{text}</span>;
    }
    return (
      <>
        <span className="bg-[var(--brand-secondary)]/50 dark:bg-[var(--brand-secondary)]/30 text-[var(--ink-primary)] font-black px-0.5">
          {text.slice(0, cleanPrefix.length)}
        </span>
        <span>{text.slice(cleanPrefix.length)}</span>
      </>
    );
  };

  return (
    <div className="space-y-5 font-sans">
      {/* Top Controls: Ranking Strategy & Write Buffering */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b-2 border-dashed border-stone-300 dark:border-stone-800">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Ranking:
          </span>
          <Button
            type="button"
            onClick={() => handleRankingChange('frequency')}
            data-active={rankingMode === 'frequency' ? 'true' : 'false'}
            aria-pressed={rankingMode === 'frequency'}
            className={filterTabVariants({ size: 'xs' })}
          >
            Frequency
          </Button>
          <Button
            type="button"
            onClick={() => handleRankingChange('time-decay')}
            data-active={rankingMode === 'time-decay' ? 'true' : 'false'}
            aria-pressed={rankingMode === 'time-decay'}
            className={filterTabVariants({ size: 'xs' })}
          >
            Time Decay
          </Button>
          {rankingMode === 'time-decay' && (
            <Button
              type="button"
              onClick={handleAdvanceClock}
              variant="tertiary"
              size="xs"
            >
              <Clock size={12} /> +60s
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            Writes:
          </span>
          <Button
            type="button"
            onClick={() => handleBatchToggle(false)}
            data-active={!batchMode ? 'true' : 'false'}
            aria-pressed={!batchMode}
            className={filterTabVariants({ size: 'xs' })}
          >
            Instant
          </Button>
          <Button
            type="button"
            onClick={() => handleBatchToggle(true)}
            data-active={batchMode ? 'true' : 'false'}
            aria-pressed={batchMode}
            className={filterTabVariants({ size: 'xs' })}
          >
            Batch (3)
          </Button>
        </div>
      </div>

      {/* Main Split: Search Bar + Live Dropdown (Left) & Top-K / Buffer (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive Typeahead Input & Suggestions */}
        <div className="lg:col-span-7 space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitSearch(queryInput);
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-subtle)] pointer-events-none z-10"
              />
              <Input
                type="text"
                inputSize="sm"
                value={queryInput}
                maxLength={MAX_QUERY_LENGTH + 4}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="Type a prefix (e.g. sys, ra, app)..."
                aria-label="Search prefix input"
                className="pl-9 pr-3"
              />
            </div>
            <Button
              type="submit"
              disabled={!queryInput.trim()}
              variant="primary"
              size="sm"
              className="h-10 px-4"
            >
              <Send size={13} /> Search
            </Button>
          </form>

          {/* Quick Prefix Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)] mr-1">
              Try prefix:
            </span>
            {QUICK_PREFIXES.map((prefix) => (
              <Button
                key={prefix}
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setQueryInput(prefix)}
                data-active={queryInput.toLowerCase() === prefix ? 'true' : 'false'}
                className={filterTabVariants({ size: 'xs', className: 'px-2 py-0.5 normal-case tracking-normal shadow-none' })}
              >
                "{prefix}"
              </Button>
            ))}
          </div>

          {/* Live Suggestions Dropdown Box */}
          <Panel variant="default">
            <div className="px-3 py-2 bg-[var(--bg-surface-muted)] border-b-2 border-[var(--border-color)] flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              <span>
                {queryInput.trim()
                  ? `Suggestions for "${queryInput.trim().toLowerCase()}"`
                  : 'Top Queries (Root Cache)'}
              </span>
              <span>Click row to search</span>
            </div>

            {queryInput.trim().length > 0 && !searchResult.valid ? (
              <div className="p-4 font-mono text-xs text-rose-700 dark:text-rose-300">
                Graceful degradation → <code className="font-bold">[]</code> (valid alphabet is{' '}
                <code className="font-bold">a-z</code> + space, max {MAX_QUERY_LENGTH} chars).
              </div>
            ) : displayItems.length === 0 ? (
              <div className="p-4 font-mono text-xs text-[var(--ink-muted)]">
                No completions match <code className="font-bold">"{queryInput}"</code> yet. Hit{' '}
                <strong>Search</strong> to add it to the Trie!
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {displayItems.map((item, idx) => (
                  <li key={item.query}>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => commitSearch(item.query)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left font-normal normal-case tracking-normal"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 font-mono text-xs">
                        <span className={tagVariants({ variant: 'default', className: 'w-5 h-5 justify-center p-0 text-[10px] font-black shrink-0' })}>
                          {idx + 1}
                        </span>
                        <span className="text-[var(--ink-primary)] truncate">
                          {renderHighlightedMatch(item.query, queryInput)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                        <span className={tagVariants({ variant: 'default' })}>
                          {rankingMode === 'frequency'
                            ? `${item.frequency} hits`
                            : `${item.score.toFixed(1)} pts`}
                        </span>
                        <ArrowUpRight size={13} className="text-[var(--ink-subtle)]" />
                      </div>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {/* Trie Path Trace */}
          <Panel variant="muted" className="px-3 py-2 font-mono text-[11px] text-[var(--ink-secondary)] flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Layers size={12} className="shrink-0" />
              {searchResult.valid && searchResult.pathChars.length > 0
                ? `Trie Path: root → ${searchResult.pathChars.map((c) => (c === ' ' ? '␣' : c)).join(' → ')}`
                : 'Trie Path: root'}
            </span>
            <span className="text-[var(--ink-muted)] font-bold">
              O({searchResult.pathChars.length}) lookup · K={service.index.getTopKLimit()}
            </span>
          </Panel>
        </div>

        {/* Right: Top-K Scoreboard & Ingestion Buffer */}
        <div className="lg:col-span-5 space-y-4">
          <Panel variant="muted" className="bg-[var(--bg-surface)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-black uppercase tracking-wider text-[var(--ink-primary)]">
                Top-{service.index.getTopKLimit()} Node Cache
              </span>
              <span className={badgeVariants({ variant: 'outline', size: 'xs' })}>
                {service.index.getTotalUniqueQueries()} queries indexed
              </span>
            </div>

            {displayItems.length === 0 ? (
              <p className="font-mono text-xs text-[var(--ink-muted)] py-2">
                No cached completions at this prefix node.
              </p>
            ) : (
              <div className="space-y-2.5">
                {displayItems.map((item) => {
                  const widthPct = Math.max(6, Math.round((item.score / maxScore) * 100));
                  return (
                    <div key={item.query} className="space-y-1 font-mono text-[11px]">
                      <div className="flex justify-between gap-2">
                        <span className="font-bold text-[var(--ink-primary)] truncate">
                          {item.query}
                        </span>
                        <span className="text-[var(--ink-muted)] shrink-0">
                          {rankingMode === 'frequency'
                            ? `${item.frequency}`
                            : `${item.score.toFixed(2)} (${item.frequency})`}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-[var(--bg-surface-muted)] border border-[var(--border-color)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--brand-secondary)] transition-all duration-200"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          {/* Ingestion Buffer Card */}
          <Panel variant="muted" className="p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-black uppercase tracking-wider text-[var(--ink-primary)]">
                <Database size={13} /> Ingestion Buffer
              </span>
              <span className="font-mono text-[11px] font-bold text-[var(--ink-muted)]">
                {batchMode ? `${pendingCount}/3 pending` : 'Instant (1/1)'}
              </span>
            </div>

            {pendingEntries.length === 0 ? (
              <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                {batchMode
                  ? 'Submit searches to accumulate writes before flushing to the Trie.'
                  : 'Switch Writes to "Batch (3)" to watch writes accumulate before flushing.'}
              </p>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {pendingEntries.map((entry) => (
                    <span
                      key={entry.query}
                      className={tagVariants({ variant: 'active' })}
                    >
                      {entry.query} ×{entry.count}
                    </span>
                  ))}
                </div>
                <Button
                  type="button"
                  onClick={handleManualFlush}
                  variant="accent"
                  size="sm"
                  className="w-full"
                >
                  Flush Batch to Trie Now
                </Button>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
