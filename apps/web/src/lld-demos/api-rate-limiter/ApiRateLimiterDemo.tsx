import { useEffect, useMemo, useRef, useState } from 'react';
import { badgeVariants, Button, buttonVariants, filterTabVariants, Panel, tagVariants } from '@repo/ui';
import { Activity, Clock, FastForward, ShieldAlert, ShieldCheck, Users, Zap } from 'lucide-react';
import type { LldDemoComponentProps } from '../../components/LldDemoShell';
import StrategyVisualizer, { type RequestPulse } from './StrategyVisualizer';
import {
  ApiRateLimiterService,
  DEMO_CLIENTS,
  type RateLimitAlgorithm,
  type RateLimitDecision,
  type Tier,
} from './engine';

interface RequestLogEntry {
  seq: number;
  clientLabel: string;
  tier: Tier;
  httpStatus: 200 | 429;
  remaining: number;
  capacity: number;
  retryAfterMs: number;
}

const ALGORITHMS: Array<{ id: RateLimitAlgorithm; label: string }> = [
  { id: 'token-bucket', label: 'Token Bucket' },
  { id: 'sliding-window', label: 'Sliding Window' },
  { id: 'leaky-bucket', label: 'Leaky Bucket' },
];

const TIERS: Array<{ id: Tier; label: string }> = [
  { id: 'FREE', label: 'FREE (4/10s)' },
  { id: 'PREMIUM', label: 'PREMIUM (8/10s)' },
  { id: 'ENTERPRISE', label: 'ENT (12/10s)' },
];

export default function ApiRateLimiterDemo({ onStatus }: LldDemoComponentProps) {
  const serviceRef = useRef<ApiRateLimiterService | null>(null);
  if (!serviceRef.current) {
    serviceRef.current = new ApiRateLimiterService('token-bucket');
  }
  const service = serviceRef.current;

  const [algorithm, setAlgorithm] = useState<RateLimitAlgorithm>('token-bucket');
  const [tier, setTier] = useState<Tier>('FREE');
  const [activeClientId, setActiveClientId] = useState<string>(DEMO_CLIENTS[0].id);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [lastDecision, setLastDecision] = useState<RateLimitDecision | null>(null);
  const [pulse, setPulse] = useState<RequestPulse | null>(null);
  const [logs, setLogs] = useState<RequestLogEntry[]>([]);
  const seqRef = useRef(1);

  const virtualNow = nowMs + clockOffsetMs;

  const clientSnapshots = useMemo(() => {
    return DEMO_CLIENTS.map((client) => ({
      ...client,
      snapshot: service.inspectClient({ clientId: client.id, tier }, virtualNow),
    }));
  }, [algorithm, service, tier, virtualNow, logs]);

  const activeSnapshot =
    clientSnapshots.find((c) => c.id === activeClientId)?.snapshot ?? clientSnapshots[0].snapshot;

  const anyClientDepleted = clientSnapshots.some((c) => c.snapshot.remaining < c.snapshot.capacity);
  const hasSlidingTimestamps =
    algorithm === 'sliding-window' &&
    clientSnapshots.some((c) => (c.snapshot.windowTimestamps?.length ?? 0) > 0);

  // Smooth live refill/drain/sliding-window animation while active
  useEffect(() => {
    if (!anyClientDepleted && !hasSlidingTimestamps) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => clearInterval(timer);
  }, [anyClientDepleted, hasSlidingTimestamps]);

  const fireRequests = (count: number) => {
    const currentNow = Date.now() + clockOffsetMs;
    const clientLabel = DEMO_CLIENTS.find((c) => c.id === activeClientId)?.id === 'client-a' ? 'Client A' : 'Client B';

    let last: RateLimitDecision | null = null;
    const batchEntries: RequestLogEntry[] = [];
    let allowedCount = 0;
    let rejectedCount = 0;

    for (let i = 0; i < count; i++) {
      const decision = service.allowRequest({ clientId: activeClientId, tier }, currentNow);
      last = decision;
      if (decision.allowed) allowedCount++;
      else rejectedCount++;

      batchEntries.push({
        seq: seqRef.current++,
        clientLabel,
        tier,
        httpStatus: decision.httpStatus,
        remaining: decision.remaining,
        capacity: decision.capacity,
        retryAfterMs: decision.retryAfterMs,
      });
    }

    setLastDecision(last);
    if (last) {
      setPulse({ id: seqRef.current, allowed: last.allowed, count });
    }
    setLogs((prev) => [...batchEntries.reverse(), ...prev].slice(0, 7));
    setNowMs(Date.now());

    if (last) {
      if (count === 1) {
        onStatus?.(
          last.allowed
            ? {
                tone: 'success',
                message: `200 OK · ${clientLabel} (${tier}) allowed · ${last.remaining}/${last.capacity} remaining`,
              }
            : {
                tone: 'error',
                message: `429 TOO MANY REQUESTS · ${clientLabel} throttled · Retry-After ${(last.retryAfterMs / 1000).toFixed(1)}s`,
              },
        );
      } else {
        onStatus?.({
          tone: rejectedCount > 0 ? 'warning' : 'success',
          message: `BURST ×${count} · ${allowedCount} allowed (200), ${rejectedCount} throttled (429) for ${clientLabel}`,
        });
      }
    }
  };

  const handleAlgorithmChange = (next: RateLimitAlgorithm) => {
    setAlgorithm(next);
    service.setAlgorithm(next);
    setLastDecision(null);
    onStatus?.({
      tone: 'neutral',
      message: `STRATEGY · Switched ApiRateLimiter to ${ALGORITHMS.find((a) => a.id === next)?.label}`,
    });
  };

  const handleTierChange = (next: Tier) => {
    setTier(next);
    setLastDecision(null);
    onStatus?.({
      tone: 'neutral',
      message: `POLICY · DefaultPolicyResolver selected ${next} tier`,
    });
  };

  const handleClientSwitch = (clientId: string) => {
    setActiveClientId(clientId);
    const label = DEMO_CLIENTS.find((c) => c.id === clientId)?.label ?? clientId;
    onStatus?.({
      tone: 'neutral',
      message: `CLIENT · Sending requests as ${label} (isolated per-client state)`,
    });
  };

  const handleAdvanceTime = () => {
    setClockOffsetMs((prev) => prev + 2500);
    setNowMs(Date.now());
    onStatus?.({
      tone: 'neutral',
      message: 'CLOCK +2.5s · Lazy replenishment / window slide evaluated',
    });
  };

  const nextRefillSec = (activeSnapshot.nextRefillInMs / 1000).toFixed(1);

  const activeClientLabel =
    DEMO_CLIENTS.find((c) => c.id === activeClientId)?.id === 'client-a' ? 'Client A' : 'Client B';

  return (
    <div className="space-y-5 font-sans">
      {/* Strategy Visualization Strip (Above Strategy Controls) */}
      <StrategyVisualizer
        algorithm={algorithm}
        snapshot={activeSnapshot}
        virtualNow={virtualNow}
        clientLabel={activeClientLabel}
        pulse={pulse}
      />

      {/* Top Controls: Algorithm, Tier, Client */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b-2 border-dashed border-stone-300 dark:border-stone-800">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 mr-1">
            Strategy:
          </span>
          {ALGORITHMS.map((alg) => (
            <Button
              key={alg.id}
              type="button"
              onClick={() => handleAlgorithmChange(alg.id)}
              data-active={algorithm === alg.id ? 'true' : 'false'}
              aria-pressed={algorithm === alg.id}
              className={filterTabVariants({ size: 'xs' })}
            >
              {alg.label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)] mr-1">
            Tier:
          </span>
          {TIERS.map((t) => (
            <Button
              key={t.id}
              type="button"
              onClick={() => handleTierChange(t.id)}
              data-active={tier === t.id ? 'true' : 'false'}
              aria-pressed={tier === t.id}
              className={filterTabVariants({ size: 'xs' })}
            >
              {t.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Main Split: Interactive Gateway Controls (Left) + Client Isolation & Log (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Request Firing, Bucket Meter, Response Headers */}
        <div className="lg:col-span-6 space-y-4">
          {/* Active Client Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              <Users size={13} /> Caller:
            </span>
            {DEMO_CLIENTS.map((c) => (
              <Button
                key={c.id}
                type="button"
                onClick={() => handleClientSwitch(c.id)}
                data-active={activeClientId === c.id ? 'true' : 'false'}
                aria-pressed={activeClientId === c.id}
                className={filterTabVariants({ size: 'xs' })}
              >
                {c.label}
              </Button>
            ))}
          </div>

          {/* Live Quota / Token Meter */}
          <Panel variant="default" className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-black uppercase tracking-wider text-[var(--ink-primary)]">
                {algorithm === 'leaky-bucket'
                  ? 'Queue Headroom'
                  : algorithm === 'sliding-window'
                    ? 'Window Quota'
                    : 'Token Bucket'}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[var(--ink-muted)]">
                <Clock size={12} />
                {activeSnapshot.nextRefillInMs > 0
                  ? `${algorithm === 'sliding-window' ? 'Slot frees' : 'Next refill'} in ${nextRefillSec}s`
                  : 'Full capacity'}
              </span>
            </div>

            {/* Discrete Capacity Cells */}
            <div className="grid grid-cols-12 gap-1.5">
              {Array.from({ length: activeSnapshot.capacity }, (_, i) => {
                const filled = i < activeSnapshot.remaining;
                return (
                  <div
                    key={i}
                    className={`h-7 border-2 rounded-none transition-all duration-150 ${
                      filled
                        ? 'bg-[var(--brand-secondary)] border-stone-900 shadow-[2px_2px_0px_0px_var(--shadow-color)]'
                        : 'bg-[var(--bg-surface-muted)] border-[var(--border-muted)]'
                    }`}
                    title={filled ? 'Available unit' : 'Consumed unit'}
                  />
                );
              })}
            </div>

            <div className="flex items-center justify-between font-mono text-xs text-[var(--ink-muted)]">
              <span>
                Remaining:{' '}
                <strong className="text-[var(--ink-primary)]">
                  {activeSnapshot.remaining} / {activeSnapshot.capacity}
                </strong>
              </span>
              <span>Window: 10s</span>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="flex-1"
                onClick={() => fireRequests(1)}
              >
                <Zap size={13} /> Send Request
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="px-3"
                onClick={() => fireRequests(5)}
              >
                Burst ×5
              </Button>
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                className="px-3"
                onClick={handleAdvanceTime}
                title="Advance virtual clock by 2.5 seconds"
              >
                <FastForward size={13} /> +2.5s
              </Button>
            </div>
          </Panel>

          {/* Last HTTP Decision Headers */}
          <Panel variant="muted" className="p-3.5 font-mono text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Gateway Response
              </span>
              {lastDecision ? (
                <span
                  className={badgeVariants({
                    variant: lastDecision.allowed ? 'success' : 'destructive',
                    size: 'xs',
                  })}
                >
                  {lastDecision.httpStatus} {lastDecision.allowed ? 'OK' : 'TOO MANY REQUESTS'}
                </span>
              ) : (
                <span className="text-[11px] text-[var(--ink-subtle)]">Idle</span>
              )}
            </div>

            {lastDecision ? (
              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-dashed border-[var(--border-muted)] text-[11px]">
                <div>
                  <span className="block text-[var(--ink-muted)]">Limit</span>
                  <strong className="text-[var(--ink-primary)]">{lastDecision.capacity}</strong>
                </div>
                <div>
                  <span className="block text-[var(--ink-muted)]">Remaining</span>
                  <strong className="text-[var(--ink-primary)]">{lastDecision.remaining}</strong>
                </div>
                <div>
                  <span className="block text-[var(--ink-muted)]">Retry-After</span>
                  <strong
                    className={
                      lastDecision.retryAfterMs > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-[var(--ink-primary)]'
                    }
                  >
                    {lastDecision.retryAfterMs > 0
                      ? `${(lastDecision.retryAfterMs / 1000).toFixed(1)}s`
                      : '0s'}
                  </strong>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[var(--ink-muted)]">
                Click <strong>Send Request</strong> or <strong>Burst ×5</strong> to test quota
                enforcement.
              </p>
            )}
          </Panel>
        </div>

        {/* Right: Per-Client Isolation & Request Stream */}
        <div className="lg:col-span-6 space-y-4">
          {/* Client Isolation Cards */}
          <div className="grid grid-cols-2 gap-3">
            {clientSnapshots.map((client) => {
              const isSelected = client.id === activeClientId;
              const isEmpty = client.snapshot.remaining === 0;
              return (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => handleClientSwitch(client.id)}
                  className={buttonVariants({
                    variant: isSelected ? 'default' : 'ghost',
                    className: `p-3 h-auto flex-col items-stretch text-left font-mono border-2 ${
                      isSelected
                        ? 'border-stone-900 dark:border-stone-200 bg-[var(--bg-surface)]'
                        : 'border-[var(--border-muted)] bg-[var(--bg-surface-muted)] opacity-85 hover:opacity-100'
                    }`,
                  })}
                >
                  <div className="flex items-center justify-between gap-1 font-mono text-[11px] mb-1">
                    <span className="font-black text-[var(--ink-primary)]">
                      {client.id === 'client-a' ? 'Client A' : 'Client B'}
                    </span>
                    <span
                      className={`font-bold ${
                        isEmpty
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {client.snapshot.remaining}/{client.snapshot.capacity}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-[var(--border-subtle)] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-150 ${
                        isEmpty ? 'bg-[var(--brand-rose)]' : 'bg-[var(--brand-secondary)]'
                      }`}
                      style={{
                        width: `${Math.round((client.snapshot.remaining / client.snapshot.capacity) * 100)}%`,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Request Stream */}
          <Panel variant="muted" className="bg-[var(--bg-surface)]">
            <div className="px-3.5 py-2 bg-[var(--bg-surface-muted)] border-b-2 border-[var(--border-color)] flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <Activity size={12} /> Recent Requests
              </span>
              <span className={tagVariants({ variant: 'default', className: 'py-0 px-1.5 text-[10px]' })}>Isolated by clientId</span>
            </div>

            {logs.length === 0 ? (
              <div className="p-4 font-mono text-xs text-[var(--ink-muted)]">
                No requests sent yet. Try bursting <strong>Client A</strong> to 429, then switch to{' '}
                <strong>Client B</strong> to verify isolation.
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
                {logs.map((entry) => (
                  <li key={entry.seq} className="px-3.5 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {entry.httpStatus === 200 ? (
                        <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <ShieldAlert size={14} className="text-rose-600 dark:text-rose-400 shrink-0" />
                      )}
                      <span className="text-[var(--ink-subtle)]">#{entry.seq}</span>
                      <span className="font-bold text-[var(--ink-primary)] truncate">
                        {entry.clientLabel}
                      </span>
                    </div>
                    <span
                      className={`font-bold shrink-0 ${
                        entry.httpStatus === 200
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {entry.httpStatus === 200
                        ? `200 OK (${entry.remaining}/${entry.capacity})`
                        : `429 Retry ${(entry.retryAfterMs / 1000).toFixed(1)}s`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
