import { ArrowDown, ArrowRight } from 'lucide-react';
import type { ClientBucketSnapshot, RateLimitAlgorithm } from './engine';

export interface RequestPulse {
  id: number;
  allowed: boolean;
  count: number;
}

interface StrategyVisualizerProps {
  algorithm: RateLimitAlgorithm;
  snapshot: ClientBucketSnapshot;
  virtualNow: number;
  clientLabel: string;
  pulse: RequestPulse | null;
}

const WINDOW_MS = 10_000;

export default function StrategyVisualizer({
  algorithm,
  snapshot,
  virtualNow,
  clientLabel,
  pulse,
}: StrategyVisualizerProps) {
  const { remaining, capacity, nextRefillInMs, windowTimestamps = [] } = snapshot;

  return (
    <div className="border-2 border-stone-900 dark:border-stone-700 bg-white dark:bg-stone-900 p-3.5 sm:p-4 shadow-[4px_4px_0px_0px_rgba(28,25,23,1)] dark:shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
      {algorithm === 'token-bucket' && (
        <TokenBucketVisual
          remaining={remaining}
          capacity={capacity}
          nextRefillInMs={nextRefillInMs}
          clientLabel={clientLabel}
          pulse={pulse}
        />
      )}

      {algorithm === 'sliding-window' && (
        <SlidingWindowVisual
          timestamps={windowTimestamps}
          capacity={capacity}
          virtualNow={virtualNow}
          nextRefillInMs={nextRefillInMs}
          clientLabel={clientLabel}
          pulse={pulse}
        />
      )}

      {algorithm === 'leaky-bucket' && (
        <LeakyBucketVisual
          queued={Math.max(0, capacity - remaining)}
          capacity={capacity}
          nextLeakInMs={nextRefillInMs}
          clientLabel={clientLabel}
          pulse={pulse}
        />
      )}
    </div>
  );
}

function TokenBucketVisual({
  remaining,
  capacity,
  nextRefillInMs,
  clientLabel,
  pulse,
}: {
  remaining: number;
  capacity: number;
  nextRefillInMs: number;
  clientLabel: string;
  pulse: RequestPulse | null;
}) {
  const fillPct = Math.round((remaining / Math.max(1, capacity)) * 100);
  const rateSec = (10 / Math.max(1, capacity)).toFixed(2);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        {/* Tap + Open-Top Bucket */}
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-1.5 mb-1 font-mono text-[10px] font-bold text-stone-600 dark:text-stone-300">
            <span className="px-1.5 py-0.5 border border-stone-900 dark:border-stone-500 bg-stone-100 dark:bg-stone-800">
              +1 / {rateSec}s
            </span>
            {nextRefillInMs > 0 && (
              <span className="w-2 h-2 bg-[#4ECDC4] border border-stone-900 inline-block animate-bounce" />
            )}
          </div>

          {/* Open-top U-shaped Bucket */}
          <div className="relative w-28 h-20 border-l-3 border-b-3 border-r-3 border-stone-900 dark:border-stone-200 bg-stone-50 dark:bg-stone-950 overflow-hidden flex flex-col justify-end">
            <div
              className="w-full bg-[#4ECDC4]/85 border-t-2 border-stone-900 transition-all duration-200"
              style={{ height: `${fillPct}%` }}
            />
            <div className="absolute inset-0 p-1.5 flex flex-wrap-reverse content-start gap-1 pointer-events-none">
              {Array.from({ length: remaining }, (_, i) => (
                <span
                  key={i}
                  className="w-3 h-3 border border-stone-900 bg-white/90 dark:bg-stone-900/90 inline-block"
                />
              ))}
            </div>
          </div>
        </div>

        {/* Outflow arrow / Status */}
        <div className="flex flex-col items-start gap-1 font-mono text-xs">
          <div className="flex items-center gap-1.5">
            <ArrowRight size={14} className="text-stone-500" />
            {pulse ? (
              <span
                key={pulse.id}
                className={`px-2 py-0.5 text-[11px] font-black border border-stone-900 transition-colors ${
                  pulse.allowed
                    ? 'bg-emerald-400 text-stone-950'
                    : 'bg-[#FF6B6B] text-stone-950'
                }`}
              >
                {pulse.allowed ? 'TOKEN CONSUMED (200)' : 'EMPTY BUCKET (429)'}
              </span>
            ) : (
              <span className="text-[11px] text-stone-500 dark:text-stone-400">
                Ready for burst
              </span>
            )}
          </div>
          <span className="text-[11px] text-stone-600 dark:text-stone-400">
            {clientLabel}: <strong>{remaining}/{capacity}</strong> tokens in bucket
          </span>
        </div>
      </div>

      {/* Caption */}
      <div className="font-mono text-[11px] text-stone-500 dark:text-stone-400 sm:text-right max-w-xs leading-relaxed">
        <strong className="text-stone-900 dark:text-stone-100 block">Token Bucket</strong>
        Refills at a steady rate into a fixed-capacity bucket, allowing instantaneous bursts up to{' '}
        <strong>{capacity}</strong>.
      </div>
    </div>
  );
}

function SlidingWindowVisual({
  timestamps,
  capacity,
  virtualNow,
  nextRefillInMs,
  clientLabel,
  pulse,
}: {
  timestamps: number[];
  capacity: number;
  virtualNow: number;
  nextRefillInMs: number;
  clientLabel: string;
  pulse: RequestPulse | null;
}) {
  const windowStart = virtualNow - WINDOW_MS;
  const used = timestamps.length;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
        <div className="flex items-center gap-2">
          <strong className="text-stone-900 dark:text-stone-100">Sliding Window [t − 10s, Now]</strong>
          <span className="px-1.5 py-0.5 border border-stone-900 dark:border-stone-600 bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200 font-bold">
            {used} / {capacity} active
          </span>
        </div>
        <span className="text-stone-500 dark:text-stone-400">
          {clientLabel} ·{' '}
          {nextRefillInMs > 0
            ? `Oldest exits in ${(nextRefillInMs / 1000).toFixed(1)}s`
            : 'Window has open slots'}
        </span>
      </div>

      {/* Timeline Track with Sliding Frame */}
      <div className="relative h-12 border-2 border-stone-900 dark:border-stone-200 bg-[#4ECDC4]/15 dark:bg-[#4ECDC4]/10 overflow-hidden">
        <div className="absolute top-0 bottom-0 left-1/2 border-l border-dashed border-stone-400 dark:border-stone-600 pointer-events-none" />

        {timestamps.map((ts, idx) => {
          const pct = Math.max(1, Math.min(98, ((ts - windowStart) / WINDOW_MS) * 100));
          return (
            <div
              key={`${ts}-${idx}`}
              style={{ left: `${pct}%` }}
              title={`Request at -${((virtualNow - ts) / 1000).toFixed(1)}s`}
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-6 bg-stone-900 dark:bg-[#4ECDC4] border-2 border-white dark:border-stone-900 shadow-[1px_1px_0px_0px_rgba(28,25,23,1)]"
            />
          );
        })}

        {pulse && !pulse.allowed && (
          <div
            key={pulse.id}
            className="absolute right-1 top-1/2 -translate-y-1/2 px-1.5 py-0.5 font-mono text-[10px] font-black bg-[#FF6B6B] text-stone-950 border border-stone-900 animate-pulse"
          >
            429 FULL
          </div>
        )}
      </div>

      {/* Axis labels */}
      <div className="flex justify-between font-mono text-[10px] text-stone-500 dark:text-stone-400">
        <span>← −10s (evicted as window slides)</span>
        <span>−5s</span>
        <span className="font-bold text-stone-900 dark:text-stone-200">Now (t) →</span>
      </div>
    </div>
  );
}

function LeakyBucketVisual({
  queued,
  capacity,
  nextLeakInMs,
  clientLabel,
  pulse,
}: {
  queued: number;
  capacity: number;
  nextLeakInMs: number;
  clientLabel: string;
  pulse: RequestPulse | null;
}) {
  const fillPct = Math.round((queued / Math.max(1, capacity)) * 100);
  const leakRateSec = (10 / Math.max(1, capacity)).toFixed(2);
  const isOverflowing = Boolean(pulse && !pulse.allowed);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        <div className="flex flex-col items-center">
          {/* Incoming request funnel */}
          <div className="flex items-center gap-1.5 mb-1 font-mono text-[10px] font-bold">
            <span className="text-stone-600 dark:text-stone-300 inline-flex items-center gap-0.5">
              <ArrowDown size={11} /> Requests In
            </span>
            {isOverflowing && (
              <span className="px-1.5 py-0.5 bg-[#FF6B6B] text-stone-950 border border-stone-900 text-[9px] font-black animate-pulse">
                OVERFLOW 429!
              </span>
            )}
          </div>

          {/* Open-top Bucket with bottom leak hole */}
          <div className="relative w-28 h-20 border-l-3 border-r-3 border-stone-900 dark:border-stone-200 bg-stone-50 dark:bg-stone-950 flex flex-col justify-end">
            <div className="absolute bottom-0 left-0 w-[42%] border-b-3 border-stone-900 dark:border-stone-200" />
            <div className="absolute bottom-0 right-0 w-[42%] border-b-3 border-stone-900 dark:border-stone-200" />

            <div
              className={`w-full border-t-2 border-stone-900 transition-all duration-200 ${
                queued >= capacity ? 'bg-[#FF6B6B]/85' : 'bg-amber-400/90'
              }`}
              style={{ height: `${fillPct}%` }}
            />
          </div>

          {/* Bottom Steady Drip */}
          <div className="h-5 flex flex-col items-center justify-start pt-0.5">
            {queued > 0 ? (
              <span className="w-2 h-2.5 bg-amber-400 border border-stone-900 inline-block animate-bounce" />
            ) : (
              <span className="w-1.5 h-1.5 bg-stone-300 dark:bg-stone-700 inline-block" />
            )}
          </div>
        </div>

        <div className="flex flex-col items-start gap-1 font-mono text-xs">
          <span className="px-2 py-0.5 text-[11px] font-bold border border-stone-900 dark:border-stone-600 bg-stone-100 dark:bg-stone-800 text-stone-900 dark:text-stone-100">
            Leaking at 1 req / {leakRateSec}s
          </span>
          <span className="text-[11px] text-stone-600 dark:text-stone-400">
            {clientLabel}: <strong>{queued}/{capacity}</strong> queued in bucket
          </span>
          {nextLeakInMs > 0 && (
            <span className="text-[10px] text-stone-500 dark:text-stone-400">
              Next drain in {(nextLeakInMs / 1000).toFixed(1)}s
            </span>
          )}
        </div>
      </div>

      {/* Caption */}
      <div className="font-mono text-[11px] text-stone-500 dark:text-stone-400 sm:text-right max-w-xs leading-relaxed">
        <strong className="text-stone-900 dark:text-stone-100 block">Leaky Bucket</strong>
        Buffers incoming bursts in a queue and drains out the bottom hole at a constant rate—excess
        overflows as <strong>429</strong>.
      </div>
    </div>
  );
}
