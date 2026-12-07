import { useEffect, useMemo, useRef, useState } from 'react';
import { badgeVariants, buttonVariants } from '@repo/ui';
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
            <button
              key={alg.id}
              type="button"
              onClick={() => handleAlgorithmChange(alg.id)}
              className={buttonVariants({
                variant: algorithm === alg.id ? 'dark' : 'tertiary',
                size: 'sm',
                className: 'px-2.5 py-1 text-[11px]',
              })}
            >
              {alg.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 mr-1">
            Tier:
          </span>
          {TIERS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleTierChange(t.id)}
              className={buttonVariants({
                variant: tier === t.id ? 'accent' : 'tertiary',
                size: 'sm',
                className: 'px-2.5 py-1 text-[11px]',
              })}
            >
              {t.label}
            </button>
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
              <button
                key={c.id}
                type="button"
                onClick={() => handleClientSwitch(c.id)}
                className={buttonVariants({
                  variant: activeClientId === c.id ? 'secondary' : 'tertiary',
                  size: 'sm',
                  className: 'px-2.5 py-1 text-[11px]',
                })}
              >
                {c.label}
              </button>
            ))}
          </div>

          {/* Live Quota / Token Meter */}
          <div className="border-2 border-stone-900 dark:border-stone-700 bg-white dark:bg-stone-900 p-4 shadow-[4px_4px_0px_0px_rgba(28,25,23,1)] dark:shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-black uppercase tracking-wider text-stone-900 dark:text-stone-100">
                {algorithm === 'leaky-bucket'
                  ? 'Queue Headroom'
                  : algorithm === 'sliding-window'
                    ? 'Window Quota'
                    : 'Token Bucket'}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-stone-600 dark:text-stone-300">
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
                        ? 'bg-[#4ECDC4] border-stone-900 shadow-[2px_2px_0px_0px_rgba(28,25,23,1)]'
                        : 'bg-stone-100 dark:bg-stone-800 border-stone-300 dark:border-stone-700'
                    }`}
                    title={filled ? 'Available unit' : 'Consumed unit'}
                  />
                );
              })}
            </div>

            <div className="flex items-center justify-between font-mono text-xs text-stone-600 dark:text-stone-400">
              <span>
                Remaining:{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  {activeSnapshot.remaining} / {activeSnapshot.capacity}
                </strong>
              </span>
              <span>Window: 10s</span>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => fireRequests(1)}
                className={buttonVariants({ variant: 'primary', size: 'sm', className: 'flex-1' })}
              >
                <Zap size={13} /> Send Request
              </button>
              <button
                type="button"
                onClick={() => fireRequests(5)}
                className={buttonVariants({ variant: 'accent', size: 'sm', className: 'px-3' })}
              >
                Burst ×5
              </button>
              <button
                type="button"
                onClick={handleAdvanceTime}
                className={buttonVariants({ variant: 'tertiary', size: 'sm', className: 'px-3' })}
                title="Advance virtual clock by 2.5 seconds"
              >
                <FastForward size={13} /> +2.5s
              </button>
            </div>
          </div>

          {/* Last HTTP Decision Headers */}
          <div className="border-2 border-stone-900 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 p-3.5 font-mono text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Gateway Response
              </span>
              {lastDecision ? (
                <span
                  className={badgeVariants({
                    variant: lastDecision.allowed ? 'success' : 'destructive',
                    className: 'py-0.5 px-2 text-[10px]',
                  })}
                >
                  {lastDecision.httpStatus} {lastDecision.allowed ? 'OK' : 'TOO MANY REQUESTS'}
                </span>
              ) : (
                <span className="text-[11px] text-stone-400">Idle</span>
              )}
            </div>

            {lastDecision ? (
              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-dashed border-stone-300 dark:border-stone-700 text-[11px]">
                <div>
                  <span className="block text-stone-500 dark:text-stone-400">Limit</span>
                  <strong className="text-stone-900 dark:text-stone-100">{lastDecision.capacity}</strong>
                </div>
                <div>
                  <span className="block text-stone-500 dark:text-stone-400">Remaining</span>
                  <strong className="text-stone-900 dark:text-stone-100">{lastDecision.remaining}</strong>
                </div>
                <div>
                  <span className="block text-stone-500 dark:text-stone-400">Retry-After</span>
                  <strong
                    className={
                      lastDecision.retryAfterMs > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-stone-900 dark:text-stone-100'
                    }
                  >
                    {lastDecision.retryAfterMs > 0
                      ? `${(lastDecision.retryAfterMs / 1000).toFixed(1)}s`
                      : '0s'}
                  </strong>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Click <strong>Send Request</strong> or <strong>Burst ×5</strong> to test quota
                enforcement.
              </p>
            )}
          </div>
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
                  className={`p-3 text-left border-2 rounded-none transition-all cursor-pointer ${
                    isSelected
                      ? 'border-stone-900 dark:border-stone-200 bg-white dark:bg-stone-900 shadow-[3px_3px_0px_0px_rgba(28,25,23,1)] dark:shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]'
                      : 'border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/60 hover:border-stone-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-mono text-[11px] mb-1">
                    <span className="font-black text-stone-900 dark:text-stone-100">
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
                  <div className="w-full h-1.5 bg-stone-200 dark:bg-stone-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-150 ${
                        isEmpty ? 'bg-rose-500' : 'bg-[#4ECDC4]'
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
          <div className="border-2 border-stone-900 dark:border-stone-700 bg-white dark:bg-stone-900">
            <div className="px-3.5 py-2 bg-stone-50 dark:bg-stone-800/80 border-b-2 border-stone-900 dark:border-stone-700 flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
              <span className="inline-flex items-center gap-1.5">
                <Activity size={12} /> Recent Requests
              </span>
              <span>Isolated by clientId</span>
            </div>

            {logs.length === 0 ? (
              <div className="p-4 font-mono text-xs text-stone-500 dark:text-stone-400">
                No requests sent yet. Try bursting <strong>Client A</strong> to 429, then switch to{' '}
                <strong>Client B</strong> to verify isolation.
              </div>
            ) : (
              <ul className="divide-y divide-stone-200 dark:divide-stone-800 font-mono text-[11px]">
                {logs.map((entry) => (
                  <li key={entry.seq} className="px-3.5 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {entry.httpStatus === 200 ? (
                        <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <ShieldAlert size={14} className="text-rose-600 dark:text-rose-400 shrink-0" />
                      )}
                      <span className="text-stone-400">#{entry.seq}</span>
                      <span className="font-bold text-stone-900 dark:text-stone-100 truncate">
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
          </div>
        </div>
      </div>
    </div>
  );
}
