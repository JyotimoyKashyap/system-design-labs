import React, { useMemo, useRef, useState } from 'react';
import { badgeVariants, buttonVariants } from '@repo/ui';
import { Hash, Plus, Search, Sparkles, FlaskConical } from 'lucide-react';
import type { LldDemoComponentProps } from '../../components/LldDemoShell';
import {
  BloomFilterConfig,
  DefaultBloomFilter,
  MurmurHashingStrategy,
  StringFunnelStrategy,
} from './engine';

const EXPECTED_OPTIONS = [10, 15, 25] as const;
const FPR_OPTIONS = [
  { label: '10%', value: 0.1 },
  { label: '5%', value: 0.05 },
  { label: '1%', value: 0.01 },
] as const;

const SAMPLE_KEYS = [
  'redis',
  'kafka',
  'raft',
  'murmur3',
  'bitset',
  'guava',
  'shard',
  'proxy',
  'cache',
  'netty',
  'grpc',
  'envoy',
  'pulsar',
  'sqlite',
  'vault',
  'nginx',
  'astro',
  'bloom',
  'funnel',
  'stripe',
  'bucket',
  'quorum',
  'leader',
  'broker',
  'offset',
];

const UNKNOWN_PROBE_KEYS = [
  'mango',
  'pluto',
  'banjo',
  'velvet',
  'zircon',
  'cactus',
  'nebula',
  'quartz',
  'fjord',
  'papaya',
  'tundra',
  'cobalt',
];

type HighlightMode = 'none' | 'add' | 'true-positive' | 'false-positive' | 'miss';

export default function BloomFilterDemo({ onStatus }: LldDemoComponentProps) {
  const [expectedN, setExpectedN] = useState<number>(15);
  const [targetFpr, setTargetFpr] = useState<number>(0.05);
  const [inputKey, setInputKey] = useState<string>('');
  const [insertedKeys, setInsertedKeys] = useState<string[]>([]);
  const [activeIndices, setActiveIndices] = useState<number[]>([]);
  const [zeroIndices, setZeroIndices] = useState<number[]>([]);
  const [highlightMode, setHighlightMode] = useState<HighlightMode>('none');
  const [hashSignature, setHashSignature] = useState<{
    key: string;
    h1: string;
    h2: string;
    indices: number[];
  } | null>(null);
  const [, setVersion] = useState(0);

  const probeCursorRef = useRef(0);

  const filter = useMemo(() => {
    const config = new BloomFilterConfig(expectedN, targetFpr);
    return new DefaultBloomFilter<string>(
      config,
      new StringFunnelStrategy(),
      new MurmurHashingStrategy(),
    );
  }, [expectedN, targetFpr]);

  const bits = filter.getBits();
  const setBitCount = filter.getSetBitCount();
  const fillPercent = Math.round((setBitCount / filter.bitArraySize) * 100);
  const estFprPercent = (filter.getCurrentEstimatedFpr() * 100).toFixed(2);
  const insertedSet = useMemo(() => new Set(insertedKeys), [insertedKeys]);

  const rebuildConfig = (nextN: number, nextFpr: number) => {
    setExpectedN(nextN);
    setTargetFpr(nextFpr);
    setInsertedKeys([]);
    setActiveIndices([]);
    setZeroIndices([]);
    setHighlightMode('none');
    setHashSignature(null);
    onStatus?.({
      tone: 'neutral',
      message: `Reconfigured BloomFilterConfig(n=${nextN}, p=${(nextFpr * 100).toFixed(0)}%) → m=${new BloomFilterConfig(nextN, nextFpr).bitArraySize} bits, k=${new BloomFilterConfig(nextN, nextFpr).kHashFunctions} hashes`,
    });
  };

  const addSingleKey = (raw: string) => {
    const key = raw.trim();
    if (!key) return;
    const res = filter.addKey(key);
    setInsertedKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
    setActiveIndices(res.indices);
    setZeroIndices([]);
    setHighlightMode('add');
    setHashSignature({ key, h1: res.hash1Hex, h2: res.hash2Hex, indices: res.indices });
    setInputKey('');
    setVersion((v) => v + 1);
    onStatus?.({
      tone: 'neutral',
      message: `ADD · "${key}" hashed to [${res.indices.join(', ')}] (${res.newlySetBits} new bit${res.newlySetBits === 1 ? '' : 's'} flipped to 1)`,
    });
  };

  const querySingleKey = (raw: string) => {
    const key = raw.trim();
    if (!key) return;
    const res = filter.mightContain(key);
    setActiveIndices(res.indices);
    setZeroIndices(res.zeroIndices);
    setHashSignature({ key, h1: res.hash1Hex, h2: res.hash2Hex, indices: res.indices });

    if (!res.probablyPresent) {
      setHighlightMode('miss');
      onStatus?.({
        tone: 'error',
        message: `DEFINITELY NOT PRESENT · "${key}" rejected at zero bit${res.zeroIndices.length === 1 ? '' : 's'} [${res.zeroIndices.join(', ')}]`,
      });
      return;
    }

    const actuallyPresent = insertedSet.has(key);
    if (actuallyPresent) {
      setHighlightMode('true-positive');
      onStatus?.({
        tone: 'success',
        message: `PROBABLY PRESENT (True Positive) · "${key}" matched all ${filter.kHashFunctions} bits [${res.indices.join(', ')}]`,
      });
    } else {
      setHighlightMode('false-positive');
      onStatus?.({
        tone: 'warning',
        message: `FALSE POSITIVE! · "${key}" was never added, yet bits [${res.indices.join(', ')}] all collided to 1`,
      });
    }
  };

  const handleAddSamples = () => {
    const candidates = SAMPLE_KEYS.filter((k) => !insertedSet.has(k)).slice(0, 5);
    if (candidates.length === 0) {
      onStatus?.({
        tone: 'neutral',
        message: 'All sample keys are already inserted — type any custom key or probe unknown words.',
      });
      return;
    }

    let lastRes = null;
    for (const key of candidates) {
      lastRes = filter.addKey(key);
    }
    setInsertedKeys((prev) => [...prev, ...candidates]);
    if (lastRes) {
      setActiveIndices(lastRes.indices);
      setZeroIndices([]);
      setHighlightMode('add');
      setHashSignature({
        key: candidates[candidates.length - 1],
        h1: lastRes.hash1Hex,
        h2: lastRes.hash2Hex,
        indices: lastRes.indices,
      });
    }
    setVersion((v) => v + 1);
    onStatus?.({
      tone: 'neutral',
      message: `BATCH ADD · Inserted ${candidates.length} keys (${candidates.join(', ')}) · Bit saturation now ${Math.round((filter.getSetBitCount() / filter.bitArraySize) * 100)}%`,
    });
  };

  const handleProbeUnknown = () => {
    const pool = UNKNOWN_PROBE_KEYS.filter((k) => !insertedSet.has(k));
    if (pool.length === 0) return;
    const key = pool[probeCursorRef.current % pool.length];
    probeCursorRef.current += 1;
    setInputKey(key);
    querySingleKey(key);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    addSingleKey(inputKey);
  };

  const activeSet = useMemo(() => new Set(activeIndices), [activeIndices]);
  const zeroSet = useMemo(() => new Set(zeroIndices), [zeroIndices]);

  return (
    <div className="space-y-5 font-sans">
      {/* Top Config Strip: BloomFilterConfig(n, p) -> m & k */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b-2 border-dashed border-stone-300 dark:border-stone-800">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Expected (n):
            </span>
            {EXPECTED_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => rebuildConfig(n, targetFpr)}
                className={buttonVariants({
                  variant: expectedN === n ? 'dark' : 'tertiary',
                  size: 'sm',
                  className: 'px-2.5 py-0.5 text-[11px]',
                })}
              >
                {n}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Target FPR (p):
            </span>
            {FPR_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => rebuildConfig(expectedN, opt.value)}
                className={buttonVariants({
                  variant: targetFpr === opt.value ? 'accent' : 'tertiary',
                  size: 'sm',
                  className: 'px-2.5 py-0.5 text-[11px]',
                })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <span className={badgeVariants({ variant: 'outline', className: 'py-0.5 px-2.5 text-[11px]' })}>
          m = {filter.bitArraySize} bits · k = {filter.kHashFunctions} hashes
        </span>
      </div>

      {/* Main Split: Controls (Left) + Live BitSet Grid (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls Column */}
        <div className="lg:col-span-5 space-y-4">
          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-stone-600 dark:text-stone-400">
              Key Input (StringFunnelStrategy → UTF-8)
            </label>
            <input
              type="text"
              value={inputKey}
              onChange={(e) => setInputKey(e.target.value)}
              placeholder="e.g. user_101 or kafka"
              className="w-full h-10 px-3 font-mono text-sm rounded-none border-2 border-stone-900 dark:border-stone-600 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#4ECDC4]"
            />

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!inputKey.trim()}
                onClick={() => addSingleKey(inputKey)}
                className={buttonVariants({ variant: 'primary', size: 'sm', className: 'w-full' })}
              >
                <Plus size={14} /> Add Key
              </button>
              <button
                type="button"
                disabled={!inputKey.trim()}
                onClick={() => querySingleKey(inputKey)}
                className={buttonVariants({ variant: 'secondary', size: 'sm', className: 'w-full' })}
              >
                <Search size={14} /> Query Set
              </button>
            </div>
          </form>

          {/* Quick Actions */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleAddSamples}
              className={buttonVariants({
                variant: 'tertiary',
                size: 'sm',
                className: 'w-full px-2.5 text-[11px]',
              })}
            >
              <Sparkles size={13} /> +5 Samples
            </button>
            <button
              type="button"
              onClick={handleProbeUnknown}
              className={buttonVariants({
                variant: 'tertiary',
                size: 'sm',
                className: 'w-full px-2.5 text-[11px]',
              })}
            >
              <FlaskConical size={13} /> Probe Unknown
            </button>
          </div>

          {/* Metrics Card */}
          <div className="border-2 border-stone-900 dark:border-stone-700 bg-white dark:bg-stone-900 p-3.5 space-y-2 font-mono text-xs">
            <div className="flex justify-between">
              <span className="text-stone-500 dark:text-stone-400">Keys Inserted</span>
              <span className="font-bold text-stone-900 dark:text-stone-100">
                {filter.keysAdded} / {expectedN}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500 dark:text-stone-400">Bit Saturation</span>
              <span className="font-bold text-stone-900 dark:text-stone-100">
                {setBitCount} / {filter.bitArraySize} ({fillPercent}%)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500 dark:text-stone-400">Live Theoretical FPR</span>
              <span
                className={`font-black ${
                  Number(estFprPercent) > targetFpr * 100
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {estFprPercent}%
              </span>
            </div>
          </div>

          {/* Inserted Keys Chips */}
          {insertedKeys.length > 0 && (
            <div className="space-y-1.5">
              <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Inserted Keys (click to query)
              </span>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {insertedKeys.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setInputKey(key);
                      querySingleKey(key);
                    }}
                    className="px-2 py-0.5 font-mono text-[11px] bg-stone-100 dark:bg-stone-800 hover:bg-[#4ECDC4] hover:text-stone-950 border border-stone-900 dark:border-stone-600 text-stone-800 dark:text-stone-200 cursor-pointer transition-colors rounded-none"
                  >
                    {key}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* BitSet Grid Column */}
        <div className="lg:col-span-7 space-y-3">
          <div className="border-2 border-stone-900 dark:border-stone-700 bg-white dark:bg-stone-900 p-4 shadow-[4px_4px_0px_0px_rgba(28,25,23,1)] dark:shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="font-mono text-xs font-black uppercase tracking-wider text-stone-900 dark:text-stone-100">
                BitSet Array [0 .. {filter.bitArraySize - 1}]
              </span>
              <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
                Murmur3 128-bit · Double Hashing
              </span>
            </div>

            {/* Bit Cells */}
            <div className="grid grid-cols-10 sm:grid-cols-12 md:grid-cols-16 gap-1">
              {bits.map((isSet, idx) => {
                const isActive = activeSet.has(idx);
                const isMissedZero = zeroSet.has(idx);

                let cellClass =
                  'h-6 font-mono text-[10px] font-bold border flex items-center justify-center rounded-none transition-all select-none ';

                if (isMissedZero) {
                  cellClass +=
                    'bg-[#FF6B6B] border-stone-900 text-stone-950 scale-105 shadow-[2px_2px_0px_0px_rgba(28,25,23,1)] z-10';
                } else if (isActive && highlightMode === 'add') {
                  cellClass +=
                    'bg-[#4ECDC4] border-stone-900 text-stone-950 scale-105 shadow-[2px_2px_0px_0px_rgba(28,25,23,1)] z-10';
                } else if (isActive && highlightMode === 'true-positive') {
                  cellClass +=
                    'bg-emerald-400 border-stone-900 text-stone-950 scale-105 shadow-[2px_2px_0px_0px_rgba(28,25,23,1)] z-10';
                } else if (isActive && highlightMode === 'false-positive') {
                  cellClass +=
                    'bg-amber-400 border-stone-900 text-stone-950 scale-105 shadow-[2px_2px_0px_0px_rgba(28,25,23,1)] z-10';
                } else if (isActive && highlightMode === 'miss') {
                  cellClass +=
                    'bg-emerald-200 dark:bg-emerald-900 border-stone-900 dark:border-emerald-400 text-stone-950 dark:text-emerald-100';
                } else if (isSet) {
                  cellClass +=
                    'bg-stone-900 dark:bg-stone-200 border-stone-900 dark:border-stone-200 text-white dark:text-stone-950';
                } else {
                  cellClass +=
                    'bg-stone-50 dark:bg-stone-950 border-stone-300 dark:border-stone-800 text-stone-400 dark:text-stone-600';
                }

                return (
                  <div
                    key={idx}
                    title={`Bit #${idx}: ${isSet ? '1' : '0'}`}
                    className={cellClass}
                  >
                    {isSet ? '1' : '0'}
                  </div>
                );
              })}
            </div>

            {/* Legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 pt-3 border-t border-dashed border-stone-300 dark:border-stone-700 font-mono text-[10px] text-stone-600 dark:text-stone-400">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 border border-stone-300 bg-stone-50 dark:bg-stone-950 inline-block" />
                0 (Unset)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 bg-stone-900 dark:bg-stone-200 inline-block" />
                1 (Set)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 border border-stone-900 bg-[#4ECDC4] inline-block" />
                Added
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 border border-stone-900 bg-emerald-400 inline-block" />
                Match
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 border border-stone-900 bg-amber-400 inline-block" />
                False Positive
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 border border-stone-900 bg-[#FF6B6B] inline-block" />
                Zero Miss
              </span>
            </div>
          </div>

          {/* Compact Double-Hashing Trace */}
          {hashSignature && (
            <div className="border-2 border-stone-900 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 font-mono text-[11px] text-stone-700 dark:text-stone-300 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1 font-bold text-stone-900 dark:text-stone-100">
                <Hash size={12} /> "{hashSignature.key}"
              </span>
              <span>h₁=0x{hashSignature.h1}</span>
              <span>h₂=0x{hashSignature.h2}</span>
              <span>
                → (h₁ + i·h₂) mod {filter.bitArraySize} = [{hashSignature.indices.join(', ')}]
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
