import React, { useEffect, useRef, useState } from 'react';
import {
  buttonVariants,
  cardVariants,
  panelVariants,
  badgeVariants,
  filterTabVariants,
  textVariants,
} from '@repo/ui';

type Tone = 'emerald' | 'accent' | 'amber' | 'rose' | 'blue' | 'purple';

const TONES: Record<Tone, { color: string; bg: string; marker: string }> = {
  emerald: { color: 'var(--brand-emerald)', bg: 'var(--bg-callout-success)', marker: 'hx-arr-emerald' },
  accent: { color: 'var(--accent)', bg: 'var(--accent-soft)', marker: 'hx-arr-accent' },
  amber: { color: 'var(--brand-amber)', bg: 'var(--bg-callout-amber)', marker: 'hx-arr-amber' },
  rose: { color: 'var(--brand-rose)', bg: 'var(--bg-callout-danger)', marker: 'hx-arr-rose' },
  blue: { color: 'var(--brand-blue)', bg: 'var(--bg-callout-info)', marker: 'hx-arr-accent' },
  purple: { color: 'var(--brand-purple)', bg: 'var(--bg-surface-alt)', marker: 'hx-arr-accent' },
};

/* ==========================================================================
   1. CASCADING FAILURE & BULKHEAD SIMULATOR
   ========================================================================== */

interface ThreadCell {
  state: 'idle' | 'ok' | 'stuck' | 'fallback';
  label: string;
}

const IDLE_THREADS: ThreadCell[] = Array.from({ length: 12 }, () => ({
  state: 'idle',
  label: 'FREE',
}));

export function HystrixCascadingFailure() {
  const [useHystrix, setUseHystrix] = useState(false);
  const [recSlow, setRecSlow] = useState(true);
  const [threads, setThreads] = useState<ThreadCell[]>(IDLE_THREADS);

  const reset = () => setThreads(IDLE_THREADS);

  const sendBurst = () => {
    if (!recSlow) {
      setThreads(
        Array.from({ length: 12 }, (_, i) => ({
          state: 'ok',
          label: i % 3 === 0 ? 'USER' : i % 3 === 1 ? 'REC' : 'WATCH',
        }))
      );
    } else if (!useHystrix) {
      setThreads(Array.from({ length: 12 }, () => ({ state: 'stuck', label: 'REC…' })));
    } else {
      setThreads([
        { state: 'stuck', label: 'REC #1' },
        { state: 'stuck', label: 'REC #2' },
        { state: 'stuck', label: 'REC #3' },
        { state: 'stuck', label: 'REC #4' },
        { state: 'fallback', label: 'FALLBACK' },
        { state: 'fallback', label: 'FALLBACK' },
        { state: 'ok', label: 'USER' },
        { state: 'ok', label: 'USER' },
        { state: 'ok', label: 'USER' },
        { state: 'ok', label: 'WATCH' },
        { state: 'ok', label: 'WATCH' },
        { state: 'ok', label: 'WATCH' },
      ]);
    }
  };

  const busyCount = threads.filter((t) => t.state === 'ok' || t.state === 'stuck').length;
  const allStuck = threads.every((t) => t.state === 'stuck');
  const hasFallback = threads.some((t) => t.state === 'fallback');

  const outcome = !recSlow
    ? {
        variant: 'status-success' as const,
        title: 'All systems healthy.',
        body: 'Requests finish in ~20ms and threads return immediately. Switch Recommendations to Slow and send another burst.',
      }
    : !useHystrix && allStuck
      ? {
          variant: 'status-error' as const,
          title: 'Cascading failure.',
          body: 'All 12 web server threads are stuck waiting on slow Recommendations. Healthy User Profile and Watchlist requests starve.',
        }
      : useHystrix && hasFallback
        ? {
            variant: 'status-success' as const,
            title: 'Blast radius contained.',
            body: 'Hystrix caps Recommendations at a 4-thread bulkhead. Overflow calls fast-fail to fallback while 8 threads serve User Profile and Watchlist.',
          }
        : {
            variant: 'callout' as const,
            title: 'Recommendations is currently slow.',
            body: 'Click Send 12 Mixed Requests to watch what happens to the 12 container threads.',
          };

  return (
    <div className={cardVariants({ variant: 'default', className: 'my-6 p-4 sm:p-5 space-y-4 not-prose' })}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
        <div className={textVariants({ type: 'label', tone: 'accent' })}>
          Interactive Simulation · 12 Container Threads
        </div>
        <div className="inline-flex border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-0.5 gap-0.5 self-start">
          <button
            type="button"
            data-active={!useHystrix ? 'true' : 'false'}
            onClick={() => { setUseHystrix(false); reset(); }}
            className={filterTabVariants({ size: 'xs' })}
          >
            Without Hystrix
          </button>
          <button
            type="button"
            data-active={useHystrix ? 'true' : 'false'}
            onClick={() => { setUseHystrix(true); reset(); }}
            className={filterTabVariants({ size: 'xs' })}
          >
            With Hystrix
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => { setRecSlow((v) => !v); reset(); }}
          className={buttonVariants({
            variant: recSlow ? 'danger' : 'secondary',
            size: 'sm',
          })}
        >
          {recSlow ? 'Recommendations: Slow (3s)' : 'Recommendations: Healthy (20ms)'}
        </button>
        <button
          type="button"
          onClick={sendBurst}
          className={buttonVariants({ variant: 'primary', size: 'sm' })}
        >
          Send 12 Mixed Requests
        </button>
        <button
          type="button"
          onClick={reset}
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
        >
          Reset
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={panelVariants({ variant: 'inset', className: 'md:col-span-2 p-3.5 space-y-3' })}>
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <span className={textVariants({ type: 'label', size: 'sm', tone: 'primary' })}>Web Server Threads</span>
            <span className={textVariants({ type: 'small' })}>{busyCount} / 12 busy</span>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {threads.map((t, i) => {
              const style =
                t.state === 'ok'
                  ? { borderColor: 'var(--brand-emerald)', background: 'var(--bg-callout-success)', color: 'var(--brand-emerald)' }
                  : t.state === 'stuck'
                    ? { borderColor: 'var(--brand-rose)', background: 'var(--bg-callout-danger)', color: 'var(--brand-rose)' }
                    : t.state === 'fallback'
                      ? { borderColor: 'var(--brand-amber)', background: 'var(--bg-callout-amber)', color: 'var(--brand-amber)' }
                      : { borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)', color: 'var(--ink-subtle)' };
              return (
                <div
                  key={i}
                  style={style}
                  className="border px-2 py-2 text-center font-mono text-xs transition-colors"
                >
                  <div className="font-semibold">T{String(i + 1).padStart(2, '0')}</div>
                  <div className="text-[10px] mt-0.5 truncate">{t.label}</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className={panelVariants({ variant: 'inset', className: 'p-3.5 space-y-2' })}>
          <div className={textVariants({ type: 'label', size: 'sm', tone: 'primary', className: 'pb-2 border-b border-[var(--border-subtle)]' })}>
            Service Status
          </div>
          {[
            { name: 'User Profile', status: !useHystrix && allStuck && recSlow ? 'Starved' : 'Healthy', tone: !useHystrix && allStuck && recSlow ? 'var(--brand-rose)' : 'var(--brand-emerald)' },
            { name: 'Recommendations', status: !recSlow ? 'Healthy' : useHystrix && hasFallback ? 'Isolated' : 'Slow (3s)', tone: !recSlow ? 'var(--brand-emerald)' : useHystrix && hasFallback ? 'var(--brand-amber)' : 'var(--brand-rose)' },
            { name: 'Watchlist', status: !useHystrix && allStuck && recSlow ? 'Starved' : 'Healthy', tone: !useHystrix && allStuck && recSlow ? 'var(--brand-rose)' : 'var(--brand-emerald)' },
          ].map((svc) => (
            <div key={svc.name} className="flex items-center justify-between px-3 py-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs">
              <span className="font-medium text-[var(--ink-primary)]">{svc.name}</span>
              <span className="font-mono text-[11px] uppercase tracking-wider" style={{ color: svc.tone }}>{svc.status}</span>
            </div>
          ))}
        </div>
      </div>

      <div className={panelVariants({ variant: outcome.variant, className: 'p-3.5 text-xs sm:text-sm leading-relaxed' })}>
        <strong className="text-[var(--ink-primary)]">{outcome.title}</strong>{' '}
        <span className="text-[var(--ink-secondary)]">{outcome.body}</span>
      </div>
    </div>
  );
}

/* ==========================================================================
   2. THE 9-STEP EXECUTION FLOWCHART
   ========================================================================== */

interface FlowNodeInfo {
  title: string;
  analogy: string;
  desc: string;
  detail: string;
}

const NODE_INFO: Record<string, FlowNodeInfo> = {
  '1': {
    title: '01. Construct Command',
    analogy: 'Packing a shipping box with instructions before mailing it.',
    desc: 'Wrap your dependency call inside a HystrixCommand (single value) or HystrixObservableCommand (stream).',
    detail: 'new GetUserCommand(userId)',
  },
  '2': {
    title: '02. Execute Command',
    analogy: 'Choosing express pickup, drop-off receipt, or live tracking.',
    desc: 'Trigger via execute() (blocking), queue() (Future), observe() (hot Observable), or toObservable() (cold Observable).',
    detail: 'All 4 wrap RxJava Observables underneath.',
  },
  '3': {
    title: '03. Response Cached?',
    analogy: 'Checking your desk folder before walking to the warehouse.',
    desc: 'If Request Caching is enabled and the same key ran in this HTTP request, return the cached value immediately.',
    detail: 'Scoped per HystrixRequestContext.',
  },
  'cache-hit': {
    title: 'Cache Hit — Return Immediately',
    analogy: 'Pulling the copy right out of your desk folder.',
    desc: 'Zero circuit check, zero thread pool usage, zero network call. The cached response returns straight to the caller.',
    detail: 'Consistent reads across one request.',
  },
  '4': {
    title: '04. Circuit Open?',
    analogy: 'Checking whether the electrical breaker is tripped off.',
    desc: 'If OPEN, Hystrix short-circuits immediately — skipping the bulkhead and dependency completely.',
    detail: 'Default trip: >= 20 req / 10s AND >= 50% errors.',
  },
  '5': {
    title: '05. Pool / Queue / Sem. Full?',
    analogy: 'A bouncer checking whether the room hit max occupancy.',
    desc: 'If the bulkhead (thread pool + queue, or semaphore permits) is saturated, reject immediately.',
    detail: 'Prevents thread starvation on the caller.',
  },
  '6': {
    title: '06. Run Dependency',
    analogy: 'Making the actual phone call with a stopwatch ticking.',
    desc: 'Invokes run() or construct(). A timer enforces the timeout (default 1000ms). Errors or timeouts jump to Fallback.',
    detail: 'HystrixBadRequestException skips fallback & stats.',
  },
  '7': {
    title: '07. Calculate Health',
    analogy: 'Keeping a live scoreboard of the last 10 seconds.',
    desc: 'Successes, failures, timeouts, and rejections feed rolling statistical buckets that drive the circuit breaker.',
    detail: 'Feeds directly back into Step 04.',
  },
  '8': {
    title: '08. Get Fallback',
    analogy: 'Switching to a backup generator or returning a safe default.',
    desc: 'Called when circuit is OPEN, pool/semaphore is FULL, call TIMES OUT, or run() throws a non-BadRequest exception.',
    detail: 'Override getFallback() (avoid network calls).',
  },
  '9': {
    title: '09. Return Response',
    analogy: 'Handing the fresh result to the caller.',
    desc: 'Command succeeded. Returns the value or wraps it in a Future / Observable matching Step 02.',
    detail: 'Populates Step 03 Request Cache if enabled.',
  },
};

interface ScenarioStep {
  node: string;
  edge: string | null;
  note: string;
}

const SCENARIOS: Record<string, { label: string; tone: Tone; steps: ScenarioStep[] }> = {
  happy: {
    label: 'Happy Path',
    tone: 'emerald',
    steps: [
      { node: '1', edge: null, note: 'Command object is instantiated with dependency parameters.' },
      { node: '2', edge: 'edge-1-2', note: 'Caller invokes execute(), queue(), observe(), or toObservable().' },
      { node: '3', edge: 'edge-2-3', note: 'Cache miss — first time running this key in this request.' },
      { node: '4', edge: 'edge-3-4', note: 'Circuit breaker is CLOSED. Dependency looks healthy.' },
      { node: '5', edge: 'edge-4-5', note: 'Thread pool has free capacity — slot granted.' },
      { node: '6', edge: 'edge-5-6', note: 'run() executes on an isolated thread and succeeds in 25ms.' },
      { node: '7', edge: 'edge-6-7', note: 'Success recorded in the rolling 10-second window.' },
      { node: '9', edge: 'edge-6-9', note: 'Live response is returned to the caller.' },
    ],
  },
  cache: {
    label: 'Cache Hit',
    tone: 'accent',
    steps: [
      { node: '1', edge: null, note: 'Command object created with the same cache key.' },
      { node: '2', edge: 'edge-1-2', note: 'Caller executes the command again inside the same HTTP request.' },
      { node: '3', edge: 'edge-2-3', note: 'Request Cache hit — matching entry found.' },
      { node: 'cache-hit', edge: 'edge-3-hit', note: 'Cached response returned immediately with zero network traffic.' },
    ],
  },
  open: {
    label: 'Circuit Open',
    tone: 'amber',
    steps: [
      { node: '1', edge: null, note: 'Command object is created.' },
      { node: '2', edge: 'edge-1-2', note: 'Caller executes the command.' },
      { node: '3', edge: 'edge-2-3', note: 'No cached response.' },
      { node: '4', edge: 'edge-3-4', note: 'Circuit breaker is OPEN. Dependency is skipped completely.' },
      { node: '8', edge: 'edge-4-8', note: 'Short-circuited straight to getFallback() in < 1ms.' },
      { node: '7', edge: 'edge-8-7', note: 'Short-circuit event is recorded in rolling metrics.' },
    ],
  },
  rejected: {
    label: 'Pool Full',
    tone: 'amber',
    steps: [
      { node: '1', edge: null, note: 'Command object is created.' },
      { node: '2', edge: 'edge-1-2', note: 'Caller executes the command.' },
      { node: '3', edge: 'edge-2-3', note: 'No cached response.' },
      { node: '4', edge: 'edge-3-4', note: 'Circuit is still CLOSED.' },
      { node: '5', edge: 'edge-4-5', note: 'Thread pool & queue (or semaphore) are 100% saturated.' },
      { node: '8', edge: 'edge-5-8', note: 'Rejected immediately and routed to getFallback().' },
      { node: '7', edge: 'edge-8-7', note: 'Rejection is reported to rolling health stats.' },
    ],
  },
  timeout: {
    label: 'Timeout',
    tone: 'rose',
    steps: [
      { node: '1', edge: null, note: 'Command object is created.' },
      { node: '2', edge: 'edge-1-2', note: 'Caller executes the command.' },
      { node: '3', edge: 'edge-2-3', note: 'Cache miss.' },
      { node: '4', edge: 'edge-3-4', note: 'Circuit is CLOSED.' },
      { node: '5', edge: 'edge-4-5', note: 'Thread slot is available.' },
      { node: '6', edge: 'edge-5-6', note: 'run() exceeds 1000ms. Hystrix fires a TIMEOUT.' },
      { node: '8', edge: 'edge-6-8', note: 'Caller stops waiting and receives getFallback().' },
      { node: '7', edge: 'edge-8-7', note: 'Timeout counts as a failure — pushes error % up.' },
      { node: '4', edge: 'edge-7-4', note: 'Updated metrics may trip the circuit OPEN.' },
    ],
  },
  exception: {
    label: 'Exception',
    tone: 'rose',
    steps: [
      { node: '1', edge: null, note: 'Command object is created.' },
      { node: '2', edge: 'edge-1-2', note: 'Caller executes the command.' },
      { node: '3', edge: 'edge-2-3', note: 'Cache miss.' },
      { node: '4', edge: 'edge-3-4', note: 'Circuit is CLOSED.' },
      { node: '5', edge: 'edge-4-5', note: 'Thread slot is available.' },
      { node: '6', edge: 'edge-5-6', note: 'run() throws RuntimeException (e.g. HTTP 500).' },
      { node: '8', edge: 'edge-6-8', note: 'Hystrix catches it and invokes getFallback().' },
      { node: '7', edge: 'edge-8-7', note: 'Failure recorded in rolling health window.' },
      { node: '4', edge: 'edge-7-4', note: 'Repeated errors trip the breaker OPEN.' },
    ],
  },
};

export function HystrixFlowchart() {
  const [scenarioKey, setScenarioKey] = useState<string>('happy');
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [inspectedOffPath, setInspectedOffPath] = useState<string | null>(null);

  const sc = SCENARIOS[scenarioKey];
  const tone = TONES[sc.tone];

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev < sc.steps.length - 1) return prev + 1;
        setPlaying(false);
        return prev;
      });
    }, 1450);
    return () => window.clearInterval(timer);
  }, [playing, sc.steps.length]);

  const visitedSteps = sc.steps.slice(0, stepIdx + 1);
  const current = sc.steps[stepIdx];
  const visitedNodes = new Set(visitedSteps.map((s) => s.node));
  const visitedEdges = new Set(visitedSteps.map((s) => s.edge).filter(Boolean) as string[]);

  const activeInfo = NODE_INFO[inspectedOffPath ?? current.node];

  const selectScenario = (key: string) => {
    setPlaying(false);
    setScenarioKey(key);
    setStepIdx(0);
    setInspectedOffPath(null);
  };

  const handleNodeClick = (nodeId: string) => {
    setPlaying(false);
    const idx = sc.steps.findIndex((s) => s.node === nodeId);
    if (idx !== -1) {
      setInspectedOffPath(null);
      setStepIdx(idx);
    } else {
      setInspectedOffPath(nodeId);
    }
  };

  const edgeProps = (edgeId: string) => {
    const isCurrent = edgeId === current.edge && !inspectedOffPath;
    const isVisited = visitedEdges.has(edgeId);
    return {
      stroke: isCurrent || isVisited ? tone.color : 'var(--border-muted)',
      strokeWidth: isCurrent ? 2.5 : isVisited ? 1.8 : 1.2,
      opacity: isCurrent ? 1 : isVisited ? 0.78 : 0.45,
      markerEnd: isCurrent || isVisited ? `url(#${tone.marker})` : 'url(#hx-arr-muted)',
      strokeDasharray: isCurrent ? '6 6' : edgeId === 'edge-7-4' || edgeId === 'edge-8-7' ? '4 4' : undefined,
    };
  };

  const renderNode = (id: string, x: number, y: number, w: number, h: number, title: string, sub: string) => {
    const isCurrent = (inspectedOffPath ?? current.node) === id;
    const isVisited = visitedNodes.has(id);
    const stroke = isCurrent ? tone.color : isVisited ? tone.color : 'var(--border-muted)';
    const fill = isCurrent ? tone.bg : 'var(--bg-surface)';
    const strokeWidth = isCurrent ? 2.5 : isVisited ? 1.5 : 1;
    const opacity = isCurrent ? 1 : isVisited ? 0.92 : 0.46;

    return (
      <g key={id} className="cursor-pointer" style={{ opacity }} onClick={() => handleNodeClick(id)}>
        <rect x={x} y={y} width={w} height={h} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
        <text x={x + w / 2} y={y + h / 2 - 5} textAnchor="middle" fontFamily="var(--font-mono)" fontSize={12} fontWeight={700} fill="var(--ink-primary)">
          {title}
        </text>
        <text x={x + w / 2} y={y + h / 2 + 13} textAnchor="middle" fontFamily="var(--font-sans)" fontSize={12} fill="var(--ink-muted)">
          {sub}
        </text>
      </g>
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setPlaying(false);
      setInspectedOffPath(null);
      setStepIdx((p) => Math.min(sc.steps.length - 1, p + 1));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setPlaying(false);
      setInspectedOffPath(null);
      setStepIdx((p) => Math.max(0, p - 1));
    }
  };

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={cardVariants({ variant: 'default', className: 'my-6 p-4 sm:p-5 space-y-4 not-prose focus:outline-none focus:border-[var(--border-strong)]' })}
    >
      <div className="space-y-3 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={textVariants({ type: 'label', tone: 'accent' })}>
            Interactive Flowchart · 6 Scenarios
          </div>
          <span className={textVariants({ type: 'small' })}>
            Step {String(stepIdx + 1).padStart(2, '0')} / {String(sc.steps.length).padStart(2, '0')} · {sc.label}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {Object.entries(SCENARIOS).map(([key, item]) => {
            const active = key === scenarioKey;
            const t = TONES[item.tone];
            return (
              <button
                key={key}
                type="button"
                onClick={() => selectScenario(key)}
                className={buttonVariants({ variant: 'outline', size: 'xs' })}
                style={active ? { borderColor: t.color, color: t.color, background: t.bg } : undefined}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={stepIdx === 0}
          onClick={() => { setPlaying(false); setInspectedOffPath(null); setStepIdx((p) => Math.max(0, p - 1)); }}
          className={buttonVariants({ variant: 'secondary', size: 'xs' })}
        >
          ← Prev
        </button>
        <button
          type="button"
          onClick={() => {
            setInspectedOffPath(null);
            if (!playing && stepIdx >= sc.steps.length - 1) setStepIdx(0);
            setPlaying((p) => !p);
          }}
          className={buttonVariants({ variant: 'primary', size: 'xs' })}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          disabled={stepIdx === sc.steps.length - 1}
          onClick={() => { setPlaying(false); setInspectedOffPath(null); setStepIdx((p) => Math.min(sc.steps.length - 1, p + 1)); }}
          className={buttonVariants({ variant: 'secondary', size: 'xs' })}
        >
          Next →
        </button>
        <button
          type="button"
          onClick={() => { setPlaying(false); setInspectedOffPath(null); setStepIdx(0); }}
          className={buttonVariants({ variant: 'ghost', size: 'xs' })}
        >
          Reset
        </button>
        <span className="ml-auto font-mono text-[10px] uppercase tracking-wider text-[var(--ink-subtle)] hidden sm:inline">
          Click any node · Arrow keys work when focused
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 items-start">
        <div className={panelVariants({ variant: 'inset', className: 'lg:col-span-3 p-2 overflow-x-auto' })}>
          <svg viewBox="0 0 600 660" className="w-full min-w-[440px] h-auto block" role="img" aria-label="Hystrix 9-step execution flowchart">
            <defs>
              <marker id="hx-arr-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ink-subtle)" opacity="0.65" />
              </marker>
              <marker id="hx-arr-accent" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)" />
              </marker>
              <marker id="hx-arr-emerald" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--brand-emerald)" />
              </marker>
              <marker id="hx-arr-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--brand-amber)" />
              </marker>
              <marker id="hx-arr-rose" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--brand-rose)" />
              </marker>
            </defs>

            <g fill="none" strokeLinecap="square">
              <path d="M 205 62 L 205 88" {...edgeProps('edge-1-2')} />
              <path d="M 205 142 L 205 168" {...edgeProps('edge-2-3')} />
              <path d="M 340 199 L 412 199" {...edgeProps('edge-3-hit')} />
              <path d="M 205 228 L 205 262" {...edgeProps('edge-3-4')} />
              <path d="M 340 293 L 394 293 L 394 512 L 420 512" {...edgeProps('edge-4-8')} />
              <path d="M 205 322 L 205 356" {...edgeProps('edge-4-5')} />
              <path d="M 340 387 L 381 387 L 381 528 L 420 528" {...edgeProps('edge-5-8')} />
              <path d="M 205 416 L 205 450" {...edgeProps('edge-5-6')} />
              <path d="M 340 486 L 368 486 L 368 544 L 420 544" {...edgeProps('edge-6-8')} />
              <path d="M 118 514 L 118 558" {...edgeProps('edge-6-7')} />
              <path d="M 265 514 L 265 558" {...edgeProps('edge-6-9')} />
              <path d="M 55 588 L 24 588 L 24 293 L 66 293" {...edgeProps('edge-7-4')} />
              <path d="M 501 564 L 501 636 L 118 636 L 118 618" {...edgeProps('edge-8-7')} />
            </g>

            <g fontFamily="var(--font-mono)" fontSize={12} fontWeight={500} fill="var(--ink-muted)">
              <text x={376} y={191} textAnchor="middle">HIT</text>
              <text x={215} y={249}>MISS</text>
              <text x={366} y={285} textAnchor="middle">OPEN</text>
              <text x={215} y={343}>CLOSED</text>
              <text x={360} y={379} textAnchor="middle">FULL</text>
              <text x={215} y={437}>OK</text>
              <text x={360} y={476} textAnchor="middle">ERR</text>
              <text x={275} y={542}>SUCCESS</text>
              <text x={39} y={445} transform="rotate(-90 39 445)" textAnchor="middle">METRICS UPDATE BREAKER</text>
              <text x={310} y={630} textAnchor="middle">FAILURE / TIMEOUT / REJECT STATS</text>
            </g>

            {renderNode('1', 70, 14, 270, 48, '01. CONSTRUCT COMMAND', 'HystrixCommand / Observable')}
            {renderNode('2', 70, 90, 270, 52, '02. EXECUTE COMMAND', 'execute · queue · observe')}
            {renderNode('3', 70, 170, 270, 58, '03. RESPONSE CACHED?', 'Check Request Cache')}
            {renderNode('cache-hit', 414, 170, 166, 58, 'RETURN CACHED', '0 network calls')}
            {renderNode('4', 70, 264, 270, 58, '04. CIRCUIT OPEN?', 'Short-circuit if unhealthy')}
            {renderNode('5', 70, 358, 270, 58, '05. POOL / SEM. FULL?', 'Bulkhead capacity check')}
            {renderNode('6', 70, 452, 270, 62, '06. RUN DEPENDENCY', 'run() / construct() + Timeout')}
            {renderNode('7', 55, 560, 128, 56, '07. HEALTH', 'Rolling stats')}
            {renderNode('9', 198, 560, 152, 56, '09. RESPONSE', 'Live result')}
            {renderNode('8', 422, 496, 158, 68, '08. FALLBACK', 'getFallback()')}
          </svg>
        </div>

        <div className={panelVariants({ variant: 'inset', className: 'lg:col-span-2 p-4 space-y-3' })}>
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <span
              className={badgeVariants({ variant: inspectedOffPath ? 'outline' : 'secondary', size: 'sm' })}
              style={!inspectedOffPath ? { color: tone.color, borderColor: tone.color, background: tone.bg } : undefined}
            >
              {inspectedOffPath ? 'Off-Path Node' : sc.label}
            </span>
            {!inspectedOffPath && (
              <span className={textVariants({ type: 'small' })}>{stepIdx + 1} / {sc.steps.length}</span>
            )}
          </div>

          <div className={textVariants({ type: 'heading', size: 'sm' })}>{activeInfo.title}</div>

          {!inspectedOffPath && (
            <div
              className="border border-[var(--border-subtle)] p-3 text-xs leading-relaxed text-[var(--ink-primary)]"
              style={{ borderLeft: `2px solid ${tone.color}`, background: tone.bg }}
            >
              <strong>In this scenario:</strong> {current.note}
            </div>
          )}

          <div className={textVariants({ type: 'body', size: 'sm' })}>{activeInfo.desc}</div>

          <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1">
            <div className={textVariants({ type: 'label', size: 'sm', tone: 'subtle' })}>Everyday Analogy</div>
            <div className="text-xs text-[var(--ink-secondary)]">{activeInfo.analogy}</div>
          </div>

          <div className="border border-[var(--border-subtle)] bg-[var(--bg-code)] px-3 py-2 font-mono text-xs text-[var(--ink-primary)]">
            {activeInfo.detail}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   3. CIRCUIT BREAKER STATE MACHINE
   ========================================================================== */

type BreakerState = 'CLOSED' | 'OPEN' | 'HALF';

export function HystrixCircuitBreaker() {
  const [cbState, setCbState] = useState<BreakerState>('CLOSED');
  const [windowItems, setWindowItems] = useState<Array<'ok' | 'fail'>>([]);
  const [shortCircuited, setShortCircuited] = useState(0);
  const [volThreshold, setVolThreshold] = useState(20);
  const [errThreshold, setErrThreshold] = useState(50);
  const [sleepRemaining, setSleepRemaining] = useState(0);
  const [logMsg, setLogMsg] = useState('Click +5 Failures a few times. Notice the circuit stays CLOSED until volume hits the minimum threshold (default 20).');
  const sleepTimerRef = useRef<number | null>(null);
  const sleepMs = 5000;

  const stopSleep = () => {
    if (sleepTimerRef.current !== null) {
      window.clearInterval(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
  };

  useEffect(() => stopSleep, []);

  const startSleep = () => {
    stopSleep();
    setSleepRemaining(sleepMs);
    sleepTimerRef.current = window.setInterval(() => {
      setSleepRemaining((prev) => {
        const next = prev - 100;
        if (next <= 0) {
          stopSleep();
          setCbState('HALF');
          setLogMsg('Sleep window elapsed -> HALF-OPEN. The very next request acts as a single recovery probe.');
          return 0;
        }
        return next;
      });
    }, 100);
  };

  const sendBatch = (ok: boolean, count: number) => {
    if (cbState === 'OPEN') {
      setShortCircuited((c) => c + count);
      setLogMsg(`Short-circuited ${count} call(s): circuit is OPEN, routed straight to getFallback().`);
      return;
    }
    if (cbState === 'HALF') {
      if (ok) {
        setCbState('CLOSED');
        setWindowItems(['ok']);
        setLogMsg('Probe succeeded -> CLOSED. Counters reset and normal traffic resumes.');
      } else {
        setCbState('OPEN');
        setLogMsg('Probe failed -> snapped back to OPEN for another 5.0s sleep.');
        startSleep();
      }
      return;
    }

    let nextWin = [...windowItems];
    let tripped = false;
    let extraShort = 0;

    for (let i = 0; i < count; i++) {
      if (tripped) {
        extraShort++;
        continue;
      }
      nextWin.push(ok ? 'ok' : 'fail');
      if (nextWin.length > 20) nextWin.shift();
      const total = nextWin.length;
      const fails = nextWin.filter((x) => x === 'fail').length;
      const pct = total ? Math.round((fails / total) * 100) : 0;
      if (total >= volThreshold && pct >= errThreshold) {
        tripped = true;
      }
    }

    setWindowItems(nextWin);
    if (extraShort > 0) setShortCircuited((c) => c + extraShort);

    const total = nextWin.length;
    const fails = nextWin.filter((x) => x === 'fail').length;
    const pct = total ? Math.round((fails / total) * 100) : 0;

    if (tripped) {
      setCbState('OPEN');
      setLogMsg(`TRIPPED OPEN! Volume (${total} >= ${volThreshold}) and error rate (${pct}% >= ${errThreshold}%) crossed thresholds. Fast-failing for 5.0s.`);
      startSleep();
    } else if (pct >= errThreshold && total < volThreshold) {
      setLogMsg(`Error rate is ${pct}%, but volume is only ${total}/${volThreshold}. Stays CLOSED until minimum volume is met.`);
    } else {
      setLogMsg(ok ? 'Success recorded in rolling window.' : 'Failure recorded in rolling window.');
    }
  };

  const resetAll = () => {
    stopSleep();
    setCbState('CLOSED');
    setWindowItems([]);
    setShortCircuited(0);
    setSleepRemaining(0);
    setLogMsg('Circuit reset to CLOSED with an empty rolling window.');
  };

  const total = windowItems.length;
  const fails = windowItems.filter((x) => x === 'fail').length;
  const errPct = total ? Math.round((fails / total) * 100) : 0;

  const pillVariant = cbState === 'CLOSED' ? 'emerald' : cbState === 'OPEN' ? 'destructive' : 'amber';

  const nodeBox = (state: BreakerState, x: number, title: string, sub: string) => {
    const active = cbState === state;
    const color = state === 'CLOSED' ? 'var(--brand-emerald)' : state === 'OPEN' ? 'var(--brand-rose)' : 'var(--brand-amber)';
    const bg = state === 'CLOSED' ? 'var(--bg-callout-success)' : state === 'OPEN' ? 'var(--bg-callout-danger)' : 'var(--bg-callout-amber)';
    return (
      <g key={state}>
        <rect
          x={x}
          y={38}
          width={170}
          height={68}
          fill={active ? bg : 'var(--bg-surface)'}
          stroke={active ? color : 'var(--border-muted)'}
          strokeWidth={active ? 2.5 : 1.2}
        />
        <text x={x + 85} y={67} textAnchor="middle" fontFamily="var(--font-mono)" fontSize={13} fontWeight={700} fill="var(--ink-primary)">
          {title}
        </text>
        <text x={x + 85} y={88} textAnchor="middle" fontFamily="var(--font-sans)" fontSize={12} fill="var(--ink-muted)">
          {sub}
        </text>
      </g>
    );
  };

  return (
    <div className={cardVariants({ variant: 'default', className: 'my-6 p-4 sm:p-5 space-y-4 not-prose' })}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
        <div className={textVariants({ type: 'label', tone: 'accent' })}>
          Interactive State Machine · Rolling 20-Request Window
        </div>
        <span className={badgeVariants({ variant: pillVariant, size: 'sm' })}>
          {cbState === 'CLOSED' ? 'CLOSED' : cbState === 'OPEN' ? 'OPEN (FAST-FAILING)' : 'HALF-OPEN (PROBE)'}
        </span>
      </div>

      <div className={panelVariants({ variant: 'inset', className: 'p-3 overflow-x-auto' })}>
        <svg viewBox="0 0 680 165" className="w-full min-w-[460px] h-auto block" role="img" aria-label="Circuit Breaker state diagram">
          <defs>
            <marker id="cb-hx-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ink-muted)" />
            </marker>
          </defs>
          <path d="M 190 72 L 248 72" fill="none" stroke="var(--ink-muted)" strokeWidth={1.5} markerEnd="url(#cb-hx-arr)" />
          <text x={219} y={61} textAnchor="middle" fontFamily="var(--font-mono)" fontSize={12} fill="var(--ink-muted)">TRIP</text>
          <path d="M 426 72 L 484 72" fill="none" stroke="var(--ink-muted)" strokeWidth={1.5} markerEnd="url(#cb-hx-arr)" />
          <text x={455} y={61} textAnchor="middle" fontFamily="var(--font-mono)" fontSize={12} fill="var(--ink-muted)">SLEEP</text>
          <path d="M 575 108 L 575 144 L 340 144 L 340 110" fill="none" stroke="var(--ink-muted)" strokeWidth={1.5} strokeDasharray="4 4" markerEnd="url(#cb-hx-arr)" />
          <text x={458} y={136} textAnchor="middle" fontFamily="var(--font-mono)" fontSize={12} fill="var(--ink-muted)">PROBE FAILS -&gt; RE-OPEN</text>
          <path d="M 575 38 L 575 14 L 105 14 L 105 34" fill="none" stroke="var(--ink-muted)" strokeWidth={1.5} markerEnd="url(#cb-hx-arr)" />
          <text x={340} y={29} textAnchor="middle" fontFamily="var(--font-mono)" fontSize={12} fill="var(--ink-muted)">PROBE SUCCEEDS -&gt; CLOSE &amp; RESET</text>

          {nodeBox('CLOSED', 20, 'CLOSED', 'Normal traffic flows')}
          {nodeBox('OPEN', 255, 'OPEN', 'Fast-fail to fallback')}
          {nodeBox('HALF', 490, 'HALF-OPEN', 'Allow 1 probe call')}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => sendBatch(true, 1)} className={buttonVariants({ variant: 'secondary', size: 'xs' })}>+1 Success</button>
        <button type="button" onClick={() => sendBatch(true, 5)} className={buttonVariants({ variant: 'secondary', size: 'xs' })}>+5 Success</button>
        <button type="button" onClick={() => sendBatch(false, 1)} className={buttonVariants({ variant: 'danger', size: 'xs' })}>+1 Failure</button>
        <button type="button" onClick={() => sendBatch(false, 5)} className={buttonVariants({ variant: 'danger', size: 'xs' })}>+5 Failures</button>
        <button type="button" onClick={resetAll} className={buttonVariants({ variant: 'ghost', size: 'xs', className: 'sm:ml-auto' })}>Reset Circuit</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className={panelVariants({ variant: 'inset', className: 'p-4 space-y-3.5' })}>
          <div className="space-y-1">
            <div className="flex justify-between font-mono text-[11px]">
              <span className="text-[var(--ink-muted)]">requestVolumeThreshold</span>
              <span className="text-[var(--ink-primary)] tabular-nums">{total} / {volThreshold}</span>
            </div>
            <div className="h-2 bg-[var(--border-subtle)] overflow-hidden">
              <div className="h-full bg-[var(--ink-primary)] transition-all" style={{ width: `${Math.min(100, (total / volThreshold) * 100)}%` }} />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between font-mono text-[11px]">
              <span className="text-[var(--ink-muted)]">errorThresholdPercentage</span>
              <span className="text-[var(--ink-primary)] tabular-nums">{errPct}% (trip &gt;= {errThreshold}%)</span>
            </div>
            <div className="relative h-2 bg-[var(--border-subtle)] overflow-hidden">
              <div className="h-full bg-[var(--brand-rose)] transition-all" style={{ width: `${errPct}%` }} />
              <div className="absolute top-0 bottom-0 w-[2px] bg-[var(--ink-primary)]" style={{ left: `${errThreshold}%` }} />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between font-mono text-[11px]">
              <span className="text-[var(--ink-muted)]">sleepWindowInMilliseconds</span>
              <span className="text-[var(--ink-primary)] tabular-nums">
                {cbState === 'OPEN' ? `${(sleepRemaining / 1000).toFixed(1)}s left` : cbState === 'HALF' ? 'Ready — send 1 probe' : '5.0s default'}
              </span>
            </div>
            <div className="h-2 bg-[var(--border-subtle)] overflow-hidden">
              <div className="h-full bg-[var(--brand-amber)] transition-all" style={{ width: `${cbState === 'OPEN' ? (sleepRemaining / sleepMs) * 100 : 0}%` }} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[var(--border-subtle)] font-mono text-[11px]">
            <label className="space-y-1.5 block">
              <span className="text-[var(--ink-muted)] block uppercase">Min Volume: {volThreshold}</span>
              <input type="range" min={4} max={20} value={volThreshold} onChange={(e) => setVolThreshold(Number(e.target.value))} className="w-full accent-[var(--ink-primary)]" />
            </label>
            <label className="space-y-1.5 block">
              <span className="text-[var(--ink-muted)] block uppercase">Error %: {errThreshold}%</span>
              <input type="range" min={20} max={80} step={10} value={errThreshold} onChange={(e) => setErrThreshold(Number(e.target.value))} className="w-full accent-[var(--ink-primary)]" />
            </label>
          </div>
        </div>

        <div className={panelVariants({ variant: 'inset', className: 'p-4 space-y-3' })}>
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
            <span className={textVariants({ type: 'label', size: 'sm', tone: 'primary' })}>Rolling Window (Last 20)</span>
            <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--brand-amber)' }}>{shortCircuited} short-circuited</span>
          </div>
          <div className="grid grid-cols-10 gap-1.5">
            {Array.from({ length: 20 }, (_, i) => {
              const item = windowItems[i];
              const style = item === 'ok'
                ? { borderColor: 'var(--brand-emerald)', background: 'var(--bg-callout-success)', color: 'var(--brand-emerald)' }
                : item === 'fail'
                  ? { borderColor: 'var(--brand-rose)', background: 'var(--bg-callout-danger)', color: 'var(--brand-rose)' }
                  : { borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)' };
              return (
                <div key={i} style={style} className="h-7 border flex items-center justify-center font-mono text-xs font-medium">
                  {item === 'ok' ? '✓' : item === 'fail' ? '×' : ''}
                </div>
              );
            })}
          </div>
          <div className="text-xs text-[var(--ink-secondary)] pt-2 border-t border-[var(--border-subtle)] leading-relaxed">
            {logMsg}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   4. THREAD POOL VS SEMAPHORE ISOLATION LAB
   ========================================================================== */

export function HystrixIsolationLab() {
  const [phase, setPhase] = useState<'idle' | 'start' | 'handoff' | 'timeout' | 'done'>('idle');
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => clearTimers, []);

  const runSim = () => {
    clearTimers();
    setPhase('start');
    timersRef.current.push(window.setTimeout(() => setPhase('handoff'), 450));
    timersRef.current.push(window.setTimeout(() => setPhase('timeout'), 1500));
    timersRef.current.push(window.setTimeout(() => setPhase('done'), 3100));
  };

  const tpStyle = {
    caller: phase === 'start' || phase === 'handoff'
      ? { borderColor: 'var(--brand-blue)', background: 'var(--bg-callout-info)' }
      : phase === 'timeout' || phase === 'done'
        ? { borderColor: 'var(--brand-emerald)', background: 'var(--bg-callout-success)' }
        : { borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)' },
    queue: phase === 'handoff' || phase === 'timeout'
      ? { borderColor: 'var(--brand-blue)', background: 'var(--bg-callout-info)' }
      : { borderColor: 'var(--border-muted)', background: 'var(--bg-surface)' },
    worker: phase === 'handoff' || phase === 'timeout'
      ? { borderColor: 'var(--brand-rose)', background: 'var(--bg-callout-danger)' }
      : { borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)' },
  };

  const semStyle = {
    caller: phase === 'start' || phase === 'handoff' || phase === 'timeout'
      ? { borderColor: 'var(--brand-rose)', background: 'var(--bg-callout-danger)' }
      : { borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)' },
    gate: phase === 'start' || phase === 'handoff' || phase === 'timeout'
      ? { borderColor: 'var(--brand-amber)', background: 'var(--bg-callout-amber)' }
      : { borderColor: 'var(--border-muted)', background: 'var(--bg-surface)' },
  };

  return (
    <div className={cardVariants({ variant: 'default', className: 'my-6 p-4 sm:p-5 space-y-4 not-prose' })}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
        <div className={textVariants({ type: 'label', tone: 'accent' })}>
          Side-by-Side Timeout Simulation
        </div>
        <button type="button" onClick={runSim} className={buttonVariants({ variant: 'primary', size: 'xs' })}>
          Simulate Slow Call (Timeout)
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className={panelVariants({ variant: 'inset', className: 'p-4 space-y-3' })}>
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
            <span className={textVariants({ type: 'heading', size: 'sm' })}>Thread Pool</span>
            <span className={badgeVariants({ variant: 'orange', size: 'xs' })}>Default</span>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs">
            <div style={tpStyle.caller} className="flex-1 p-2.5 border text-center transition-colors">
              <div className="font-semibold text-[var(--ink-primary)]">Caller</div>
              <div className="text-[11px] text-[var(--ink-muted)]">Tomcat</div>
            </div>
            <span className="text-[var(--ink-subtle)]">→</span>
            <div style={tpStyle.queue} className="w-16 p-2 border border-dashed text-center transition-colors">
              <div className="font-semibold text-[var(--ink-primary)]">Queue</div>
              <div className="text-[11px] text-[var(--ink-muted)]">tiny</div>
            </div>
            <span className="text-[var(--ink-subtle)]">→</span>
            <div style={tpStyle.worker} className="flex-1 p-2.5 border text-center transition-colors">
              <div className="font-semibold text-[var(--ink-primary)]">Worker</div>
              <div className="text-[11px] text-[var(--ink-muted)]">Pool</div>
            </div>
          </div>
          <div className={panelVariants({ variant: phase === 'timeout' || phase === 'done' ? 'status-success' : 'default', className: 'p-3 text-xs text-[var(--ink-secondary)] leading-relaxed' })}>
            {phase === 'idle' && 'Click Simulate Slow Call to watch the caller walk away when the 1000ms timer fires.'}
            {phase === 'start' && '0ms: Caller submits task to Hystrix pool and arms a 1000ms timeout.'}
            {phase === 'handoff' && '100ms: Isolated worker thread is waiting on the slow dependency.'}
            {(phase === 'timeout' || phase === 'done') && '1000ms TIMEOUT: Caller returns getFallback() FREE immediately. Only the worker thread stayed busy.'}
          </div>
        </div>

        <div className={panelVariants({ variant: 'inset', className: 'p-4 space-y-3' })}>
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
            <span className={textVariants({ type: 'heading', size: 'sm' })}>Semaphore</span>
            <span className={badgeVariants({ variant: 'blue', size: 'xs' })}>Lightweight</span>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs">
            <div style={semStyle.caller} className="flex-1 p-2.5 border text-center transition-colors">
              <div className="font-semibold text-[var(--ink-primary)]">Caller</div>
              <div className="text-[11px] text-[var(--ink-muted)]">Runs directly</div>
            </div>
            <span className="text-[var(--ink-subtle)]">→</span>
            <div style={semStyle.gate} className="flex-1 p-2.5 border border-dashed text-center transition-colors">
              <div className="font-semibold text-[var(--ink-primary)]">Permits</div>
              <div className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                {phase === 'idle' || phase === 'done' ? '3 / 3 free' : '2 / 3 free'}
              </div>
            </div>
          </div>
          <div className={panelVariants({ variant: phase === 'timeout' || phase === 'start' || phase === 'handoff' ? 'status-error' : 'default', className: 'p-3 text-xs text-[var(--ink-secondary)] leading-relaxed' })}>
            {phase === 'idle' && 'No extra thread spawned — just an atomic counter capping concurrency.'}
            {phase === 'start' && '0ms: Caller grabs 1 permit and executes the slow I/O itself (blocked).'}
            {phase === 'handoff' && '100ms: Caller thread is still stuck inside the slow socket read.'}
            {phase === 'timeout' && '1000ms: Caller is still blocked — Hystrix cannot interrupt a blocking read mid-flight.'}
            {phase === 'done' && '3000ms: Slow I/O finally returned. Caller thread lost 3 full seconds.'}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   5. REQUEST CACHING & COLLAPSING SANDBOX
   ========================================================================== */

export function HystrixCacheCollapse() {
  const [cacheOn, setCacheOn] = useState(true);
  const [cached, setCached] = useState(false);
  const [appCalls, setAppCalls] = useState(0);
  const [netCalls, setNetCalls] = useState(0);
  const [rcLogs, setRcLogs] = useState<string[]>([]);

  const [queue, setQueue] = useState<number[]>([]);
  const [progress, setProgress] = useState(0);
  const [indCalls, setIndCalls] = useState(0);
  const [batchCalls, setBatchCalls] = useState(0);
  const [colLogs, setColLogs] = useState<string[]>([]);

  const queueRef = useRef<number[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const callUser42 = () => {
    const nextApp = appCalls + 1;
    setAppCalls(nextApp);
    if (cacheOn && cached) {
      setRcLogs((prev) => [...prev.slice(-4), `[HIT]  #${nextApp} getUser(42) -> 0ms (reused)`]);
    } else {
      const nextNet = netCalls + 1;
      setNetCalls(nextNet);
      if (cacheOn) setCached(true);
      setRcLogs((prev) => [...prev.slice(-4), `[${cacheOn ? 'MISS' : 'OFF '}] #${nextApp} getUser(42) -> network call #${nextNet}`]);
    }
  };

  const enqueueCollapse = (id: number) => {
    setIndCalls((c) => c + 1);
    queueRef.current = [...queueRef.current, id];
    setQueue([...queueRef.current]);

    if (timerRef.current === null) {
      let pct = 0;
      timerRef.current = window.setInterval(() => {
        pct += 8;
        if (pct >= 100) {
          if (timerRef.current !== null) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }
          const batch = [...queueRef.current];
          queueRef.current = [];
          setQueue([]);
          setProgress(0);
          setBatchCalls((b) => {
            const nextB = b + 1;
            setColLogs((prev) => [
              ...prev.slice(-4),
              `[BATCH #${nextB}] getUsers([${batch.join(', ')}]) <- ${batch.length} merged`,
            ]);
            return nextB;
          });
        } else {
          setProgress(pct);
        }
      }, 90);
    }
  };

  return (
    <div className="my-6 grid grid-cols-1 lg:grid-cols-2 gap-4 not-prose">
      {/* Request Caching */}
      <div className={cardVariants({ variant: 'default', className: 'p-4 sm:p-5 space-y-4' })}>
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
          <div>
            <div className={textVariants({ type: 'label', size: 'sm', tone: 'accent' })}>Request Cache</div>
            <div className={textVariants({ type: 'heading', size: 'sm', className: 'mt-1' })}>Same HTTP Request Reuse</div>
          </div>
          <button
            type="button"
            onClick={() => setCacheOn((v) => !v)}
            className={buttonVariants({ variant: cacheOn ? 'primary' : 'outline', size: 'xs' })}
          >
            Cache: {cacheOn ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={callUser42} className={buttonVariants({ variant: 'primary', size: 'xs' })}>
            Call getUser(42)
          </button>
          <button
            type="button"
            onClick={() => { setCached(false); setAppCalls(0); setNetCalls(0); setRcLogs([]); }}
            className={buttonVariants({ variant: 'secondary', size: 'xs' })}
          >
            New HTTP Request
          </button>
        </div>

        <div className="grid grid-cols-2 border border-[var(--border-subtle)] divide-x divide-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-center">
          <div className="p-2.5">
            <div className="font-mono text-xl font-medium tabular-nums text-[var(--ink-primary)]">{appCalls}</div>
            <div className={textVariants({ type: 'label', size: 'sm' })}>App Calls</div>
          </div>
          <div className="p-2.5">
            <div className="font-mono text-xl font-medium tabular-nums" style={{ color: 'var(--brand-emerald)' }}>{netCalls}</div>
            <div className={textVariants({ type: 'label', size: 'sm' })}>Network Calls</div>
          </div>
        </div>

        <div className="border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 font-mono text-xs space-y-1 min-h-[104px] text-[var(--ink-primary)]">
          {rcLogs.length === 0 ? (
            <div className="text-[var(--ink-subtle)]">// Click Call getUser(42) repeatedly to see cache hits.</div>
          ) : (
            rcLogs.map((l, i) => <div key={i}>{l}</div>)
          )}
        </div>
      </div>

      {/* Request Collapsing */}
      <div className={cardVariants({ variant: 'default', className: 'p-4 sm:p-5 space-y-4' })}>
        <div className="pb-3 border-b border-[var(--border-subtle)]">
          <div className={textVariants({ type: 'label', size: 'sm', className: 'text-[var(--brand-purple)]' })}>HystrixCollapser</div>
          <div className={textVariants({ type: 'heading', size: 'sm', className: 'mt-1' })}>Batch Concurrent Calls</div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[1, 2, 3, 4].map((id) => (
            <button key={id} type="button" onClick={() => enqueueCollapse(id)} className={buttonVariants({ variant: 'outline', size: 'xs' })}>
              + #{id}
            </button>
          ))}
          <button
            type="button"
            onClick={() => [1, 2, 3, 4].forEach((id, i) => window.setTimeout(() => enqueueCollapse(id), i * 80))}
            className={buttonVariants({ variant: 'primary', size: 'xs' })}
          >
            Burst All 4
          </button>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-mono text-[11px]">
            <span className="text-[var(--ink-muted)]">Window (demo 1.2s · real 10ms)</span>
            <span className="text-[var(--ink-primary)]">{queue.length ? `Queue [${queue.join(',')}]` : 'Idle'}</span>
          </div>
          <div className="h-2 bg-[var(--border-subtle)] overflow-hidden">
            <div className="h-full transition-all duration-75" style={{ width: `${progress}%`, background: 'var(--brand-purple)' }} />
          </div>
        </div>

        <div className="grid grid-cols-2 border border-[var(--border-subtle)] divide-x divide-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-center">
          <div className="p-2.5">
            <div className="font-mono text-xl font-medium tabular-nums text-[var(--ink-primary)]">{indCalls}</div>
            <div className={textVariants({ type: 'label', size: 'sm' })}>Individual</div>
          </div>
          <div className="p-2.5">
            <div className="font-mono text-xl font-medium tabular-nums" style={{ color: 'var(--brand-purple)' }}>{batchCalls}</div>
            <div className={textVariants({ type: 'label', size: 'sm' })}>Batch Calls</div>
          </div>
        </div>

        <div className="border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 font-mono text-xs space-y-1 min-h-[104px] text-[var(--ink-primary)]">
          {colLogs.length === 0 ? (
            <div className="text-[var(--ink-subtle)]">// Click several +# buttons fast or Burst All 4.</div>
          ) : (
            colLogs.map((l, i) => <div key={i}>{l}</div>)
          )}
        </div>
      </div>
    </div>
  );
}
