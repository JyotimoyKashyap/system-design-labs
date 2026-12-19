import { useMemo, useRef, useState } from 'react';
import {
  badgeVariants,
  buttonVariants,
  filterTabVariants,
  inputVariants,
  metricPanelVariants,
  panelVariants,
  segmentedGroupVariants,
  tagVariants,
  TextField,
} from '@repo/ui';
import {
  ArrowLeftRight,
  Database,
  Layers,
  Play,
  Plus,
  Search,
  Trash2,
  Zap,
} from 'lucide-react';
import type { LldDemoComponentProps } from '../../components/LldDemoShell';
import {
  CacheEngine,
  type CacheEventTone,
  type CacheMode,
  type PolicyType,
} from './engine';

const QUICK_KEYS = [
  { key: 'user:1', value: 'Ananya' },
  { key: 'user:2', value: 'Rohan' },
  { key: 'cfg:db', value: 'pg-prod' },
  { key: 'tok:a9', value: 'active' },
  { key: 'sku:42', value: 'in-stock' },
  { key: 'geo:in', value: 'BLR' },
];

const EVENT_TONE_CLASS: Record<CacheEventTone, string> = {
  neutral: 'text-[var(--ink-secondary)]',
  success: 'text-[var(--brand-emerald)]',
  warning: 'text-[#8c6409] dark:text-[#e3b962]',
  error: 'text-[var(--brand-rose)]',
};

export default function CacheLldDemo({ onStatus }: LldDemoComponentProps) {
  const engineRef = useRef<CacheEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new CacheEngine({ capacity: 4, policy: 'LRU', mode: 'DIRECT' });
  }
  const engine = engineRef.current;

  const [snap, setSnap] = useState(() => engine.getSnapshot());
  const [keyInput, setKeyInput] = useState('user:2');
  const [valueInput, setValueInput] = useState('Rohan');

  const notify = (next: ReturnType<CacheEngine['getSnapshot']>) => {
    setSnap(next);
    if (next.events[0]) {
      const ev = next.events[0];
      onStatus?.({ tone: ev.tone, message: `${ev.action} · ${ev.detail}` });
    }
  };

  const handlePut = (k = keyInput, v = valueInput) => {
    try {
      const next = engine.put(k, v);
      notify(next);
    } catch (err) {
      onStatus?.({
        tone: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleGet = (k = keyInput) => {
    try {
      const { snapshot } = engine.get(k);
      notify(snapshot);
    } catch (err) {
      onStatus?.({
        tone: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleRemove = (k: string) => {
    notify(engine.remove(k));
  };

  const handlePolicyChange = (p: PolicyType) => {
    notify(engine.setPolicy(p));
  };

  const handleModeChange = (m: CacheMode) => {
    notify(engine.setMode(m));
  };

  const handleCapacityChange = (cap: number) => {
    notify(engine.setCapacity(cap));
  };

  const handleDrain = () => {
    notify(engine.drainQueues());
  };

  const entryMap = useMemo(() => {
    const m = new Map<string, { value: string; freq: number }>();
    for (const e of snap.entries) {
      m.set(e.key, { value: e.value, freq: e.freq });
    }
    return m;
  }, [snap.entries]);

  const pendingCount = snap.readQueue.length + snap.writeQueue.length;
  const isOverCap = snap.mapSize > snap.capacity;

  const renderPolicyNode = (key: string, showFreq: boolean) => {
    const entry = entryMap.get(key);
    const isVictim = snap.evictionCandidate === key;
    const isTouched = snap.lastTouchedKey === key;

    return (
      <div
        key={key}
        className={panelVariants({
          variant: isVictim ? 'status-error' : isTouched ? 'status-success' : 'default',
          className: 'px-2.5 py-2 min-w-[112px] flex flex-col gap-1.5',
        })}
      >
        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => handleGet(key)}
            className={buttonVariants({
              variant: 'ghost',
              size: 'xs',
              className: 'px-0 py-0 h-auto normal-case tracking-normal font-mono font-semibold text-xs text-[var(--ink-primary)] hover:bg-transparent hover:text-[var(--accent)]',
            })}
            title={`Simulate GET("${key}")`}
          >
            {key}
          </button>
          <button
            type="button"
            onClick={() => handleRemove(key)}
            className={buttonVariants({
              variant: 'ghost',
              size: 'xs',
              className: 'px-0.5 py-0 h-auto text-[var(--ink-subtle)] hover:text-[var(--brand-rose)] hover:bg-transparent',
            })}
            aria-label={`Remove ${key}`}
            title={`Remove ${key}`}
          >
            <Trash2 size={11} />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
          <span className="text-[var(--ink-muted)] truncate">
            {entry ? entry.value : '(deleted)'}
          </span>
          {showFreq && entry && (
            <span className={tagVariants({ variant: 'default', className: 'px-1 py-0 text-[9px] shrink-0' })}>
              f={entry.freq}
            </span>
          )}
        </div>

        {isVictim && (
          <span className={badgeVariants({ variant: 'destructive', size: 'xs', className: 'self-start text-[9px] px-1 py-0' })}>
            Next Evict
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* 1. STRATEGY & ARCHITECTURE CONTROLS */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <TextField type="label" size="sm" as="span">
              Policy
            </TextField>
            <div className={segmentedGroupVariants()}>
              {(['LRU', 'LFU'] as PolicyType[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  data-active={snap.policy === p ? 'true' : 'false'}
                  onClick={() => handlePolicyChange(p)}
                  className={filterTabVariants({ size: 'xs' })}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <TextField type="label" size="sm" as="span">
              Mode
            </TextField>
            <div className={segmentedGroupVariants()}>
              <button
                type="button"
                data-active={snap.mode === 'DIRECT' ? 'true' : 'false'}
                onClick={() => handleModeChange('DIRECT')}
                className={filterTabVariants({ size: 'xs' })}
              >
                Direct Policy
              </button>
              <button
                type="button"
                data-active={snap.mode === 'ASYNC' ? 'true' : 'false'}
                onClick={() => handleModeChange('ASYNC')}
                className={filterTabVariants({ size: 'xs' })}
              >
                Caffeine Async
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <TextField type="label" size="sm" as="span">
            Capacity
          </TextField>
          <div className={segmentedGroupVariants()}>
            {[3, 4, 5, 6].map((cap) => (
              <button
                key={cap}
                type="button"
                data-active={snap.capacity === cap ? 'true' : 'false'}
                onClick={() => handleCapacityChange(cap)}
                className={filterTabVariants({ size: 'xs' })}
              >
                {cap}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 2. INTERACTION BAR (PUT / GET + PRESETS) */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="flex-1 flex gap-2">
            <input
              type="text"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="key (e.g. user:2)"
              aria-label="Cache key"
              className={inputVariants({ size: 'sm', className: 'flex-1 min-w-0' })}
            />
            <input
              type="text"
              value={valueInput}
              onChange={(e) => setValueInput(e.target.value)}
              placeholder="value"
              aria-label="Cache value"
              className={inputVariants({ size: 'sm', className: 'flex-1 min-w-0' })}
            />
          </div>

          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handlePut()}
              className={buttonVariants({ variant: 'primary', size: 'sm' })}
            >
              <Plus size={13} />
              <span>PUT</span>
            </button>
            <button
              type="button"
              onClick={() => handleGet()}
              className={buttonVariants({ variant: 'secondary', size: 'sm' })}
            >
              <Search size={13} />
              <span>GET</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <TextField type="small" as="span" className="mr-1">
            Quick PUT:
          </TextField>
          {QUICK_KEYS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              onClick={() => {
                setKeyInput(preset.key);
                setValueInput(preset.value);
                handlePut(preset.key, preset.value);
              }}
              className={buttonVariants({
                variant: entryMap.has(preset.key) ? 'tonal' : 'outline',
                size: 'xs',
                className: 'normal-case tracking-normal',
              })}
            >
              {preset.key}
            </button>
          ))}
        </div>
      </div>

      {/* 3. ASYNC ZONES (ONLY IN CAFFEINE ASYNC MODE) */}
      {snap.mode === 'ASYNC' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Fast Zone: ConcurrentHashMap */}
          <div className="lg:col-span-4 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-1.5">
                <Zap size={13} className="text-[var(--brand-emerald)]" aria-hidden="true" />
                <TextField type="label" size="sm" as="span" className="text-[var(--ink-primary)]">
                  Fast Zone · Map
                </TextField>
              </div>
              <span className={badgeVariants({ variant: isOverCap ? 'warning' : 'success', size: 'xs' })}>
                {snap.mapSize}/{snap.capacity}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {snap.entries.length === 0 ? (
                <TextField type="small">Empty map</TextField>
              ) : (
                snap.entries.map((e) => (
                  <span key={e.key} className={tagVariants({ variant: 'default' })}>
                    {e.key}={e.value}
                  </span>
                ))
              )}
            </div>
          </div>

          {/* Messaging Zone: Lossy Read Ring Buffer + Strict Write Queue */}
          <div className="lg:col-span-5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-1.5">
                <Layers size={13} className="text-[var(--accent)]" aria-hidden="true" />
                <TextField type="label" size="sm" as="span" className="text-[var(--ink-primary)]">
                  Messaging Zone · Queues
                </TextField>
              </div>
              <span className={badgeVariants({ variant: snap.droppedReads > 0 ? 'warning' : 'outline', size: 'xs' })}>
                Dropped: {snap.droppedReads}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <TextField type="small" as="span">
                  Read Ring Buffer (Lossy)
                </TextField>
                <TextField type="small" as="span">
                  {snap.readQueue.length}/{snap.readQueueCapacity}
                </TextField>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {Array.from({ length: snap.readQueueCapacity }).map((_, idx) => {
                  const ev = snap.readQueue[idx];
                  return (
                    <div
                      key={idx}
                      className={panelVariants({
                        variant: ev ? 'status-info' : 'inset',
                        className: 'px-2 py-1.5 font-mono text-[10px] text-center truncate',
                      })}
                    >
                      {ev ? `R:${ev.key}` : '—'}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <TextField type="small" as="span">
                  Write Queue (Strict / Lossless)
                </TextField>
                <TextField type="small" as="span">
                  {snap.writeQueue.length} pending
                </TextField>
              </div>
              <div className="flex flex-wrap gap-1.5 min-h-[26px]">
                {snap.writeQueue.length === 0 ? (
                  <TextField type="small">No pending writes</TextField>
                ) : (
                  snap.writeQueue.map((ev) => (
                    <span key={ev.id} className={badgeVariants({ variant: ev.kind === 'REMOVE' ? 'destructive' : 'secondary', size: 'xs' })}>
                      {ev.kind}:{ev.key}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Slow Zone: Maintenance Worker Trigger */}
          <div className="lg:col-span-3 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 pb-2 border-b border-[var(--border-subtle)]">
                <Database size={13} className="text-[var(--ink-primary)]" aria-hidden="true" />
                <TextField type="label" size="sm" as="span" className="text-[var(--ink-primary)]">
                  Slow Zone · Worker
                </TextField>
              </div>
              <TextField type="small" as="p">
                Drains read &amp; write queues sequentially into the {snap.policy} list and evicts if map &gt; {snap.capacity}.
              </TextField>
            </div>

            <button
              type="button"
              onClick={handleDrain}
              className={buttonVariants({
                variant: pendingCount > 0 || isOverCap ? 'accent' : 'outline',
                size: 'sm',
                className: 'w-full',
              })}
            >
              <Play size={12} />
              <span>Drain Queues ({pendingCount})</span>
            </button>
          </div>
        </div>
      )}

      {/* 4. EVICTION POLICY DATA STRUCTURE VIEW */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2">
            <ArrowLeftRight size={14} className="text-[var(--accent)]" aria-hidden="true" />
            <TextField type="label" size="md" as="span" className="text-[var(--ink-primary)]">
              {snap.policy === 'LRU'
                ? 'LRULinkedList · HEAD (MRU) ↔ TAIL (LRU)'
                : `LFU Frequency Buckets · minFreq = ${snap.minFreq}`}
            </TextField>
          </div>
          <TextField type="small" as="span">
            Click any key to trigger GET (HIT)
          </TextField>
        </div>

        {snap.policy === 'LRU' ? (
          <div className="flex flex-wrap items-center gap-2 min-h-[76px]">
            {snap.lruOrder.length === 0 ? (
              <TextField type="small">Cache empty — insert a key above to populate the doubly linked list.</TextField>
            ) : (
              <>
                <span className={tagVariants({ variant: 'success' })}>HEAD (MRU)</span>
                {snap.lruOrder.map((key) => (
                  <div key={key} className="inline-flex items-center gap-2">
                    <span className="font-mono text-xs text-[var(--ink-subtle)]" aria-hidden="true">↔</span>
                    {renderPolicyNode(key, false)}
                  </div>
                ))}
                <span className="font-mono text-xs text-[var(--ink-subtle)]" aria-hidden="true">↔</span>
                <span className={tagVariants({ variant: 'default' })}>TAIL (LRU)</span>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2.5 min-h-[76px]">
            {snap.lfuBuckets.length === 0 ? (
              <TextField type="small">Cache empty — insert a key above to populate frequency buckets.</TextField>
            ) : (
              snap.lfuBuckets.map((bucket) => {
                const isMin = bucket.freq === snap.minFreq;
                return (
                  <div
                    key={bucket.freq}
                    className="flex flex-col sm:flex-row sm:items-center gap-2.5 p-2.5 border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                  >
                    <div className="flex items-center gap-1.5 sm:w-28 shrink-0">
                      <span className={badgeVariants({ variant: isMin ? 'destructive' : 'outline', size: 'xs' })}>
                        freq = {bucket.freq}
                      </span>
                      {isMin && (
                        <TextField type="small" tone="danger" as="span">
                          min
                        </TextField>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {bucket.keys.map((key, idx) => (
                        <div key={key} className="inline-flex items-center gap-2">
                          {idx > 0 && (
                            <span className="font-mono text-xs text-[var(--ink-subtle)]" aria-hidden="true">↔</span>
                          )}
                          {renderPolicyNode(key, true)}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* 5. METRICS STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">
            Size / Cap
          </TextField>
          <span className={`font-mono text-lg font-semibold tabular-nums ${isOverCap ? 'text-[#8c6409] dark:text-[#e3b962]' : 'text-[var(--ink-primary)]'}`}>
            {snap.mapSize} / {snap.capacity}
          </span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">
            Hit Rate
          </TextField>
          <span className="font-mono text-lg font-semibold text-[var(--brand-emerald)] tabular-nums">
            {snap.metrics.hitRatePct}%
          </span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">
            Hits / Misses
          </TextField>
          <span className="font-mono text-lg font-semibold text-[var(--ink-primary)] tabular-nums">
            {snap.metrics.hits} / {snap.metrics.misses}
          </span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">
            Evictions
          </TextField>
          <span className={`font-mono text-lg font-semibold tabular-nums ${snap.metrics.evictions > 0 ? 'text-[var(--brand-rose)]' : 'text-[var(--ink-primary)]'}`}>
            {snap.metrics.evictions}
          </span>
        </div>
      </div>

      {/* 6. OPERATION TRACE LOG */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] flex items-center justify-between">
          <TextField type="label" size="sm" as="span">
            Cache Operation Trace
          </TextField>
          <TextField type="small" as="span">
            {snap.events.length} events
          </TextField>
        </div>
        <div className="max-h-40 overflow-y-auto divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
          {snap.events.length === 0 ? (
            <div className="px-3.5 py-3 text-[var(--ink-subtle)]">
              Seeded with 3 entries ({snap.entries.map((e) => e.key).join(', ')}). Run PUT, GET, or swap policies above!
            </div>
          ) : (
            snap.events.slice(0, 12).map((ev) => (
              <div key={ev.id} className="px-3.5 py-2 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5">
                <span className="font-semibold text-[var(--ink-subtle)] shrink-0 sm:w-28">
                  {ev.action}
                </span>
                <span className={`${EVENT_TONE_CLASS[ev.tone]} break-words`}>
                  {ev.detail}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
