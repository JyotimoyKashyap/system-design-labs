import { useRef, useState } from 'react';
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
  FileText,
  Layers,
  Play,
  Send,
  Terminal,
  Zap,
} from 'lucide-react';
import type { LldDemoComponentProps } from '../../components/LldDemoShell';
import {
  ALL_LOG_LEVELS,
  LoggingFrameworkEngine,
  type EventTone,
  type FormatterType,
  type LogLevel,
} from './engine';

const LEVEL_BADGE_VARIANT: Record<LogLevel, 'outline' | 'blue' | 'warning' | 'destructive' | 'primary'> = {
  DEBUG: 'outline',
  INFO: 'blue',
  WARN: 'warning',
  ERROR: 'destructive',
  FATAL: 'primary',
};

const EVENT_TONE_CLASS: Record<EventTone, string> = {
  neutral: 'text-[var(--ink-secondary)]',
  success: 'text-[var(--brand-emerald)]',
  warning: 'text-[#8c6409] dark:text-[#e3b962]',
  error: 'text-[var(--brand-rose)]',
};

export default function LoggingFrameworkDemo({ onStatus }: LldDemoComponentProps) {
  const engineRef = useRef<LoggingFrameworkEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new LoggingFrameworkEngine({ queueCapacity: 5, rootLevel: 'INFO' });
  }
  const engine = engineRef.current;

  const [snap, setSnap] = useState(() => engine.getSnapshot());
  const [selectedLogger, setSelectedLogger] = useState('OrderService');
  const [selectedLevel, setSelectedLevel] = useState<LogLevel>('INFO');
  const [messageInput, setMessageInput] = useState('Order #1042 processed');

  const sync = (next: ReturnType<LoggingFrameworkEngine['getSnapshot']>) => {
    setSnap(next);
    if (next.trace[0]) {
      onStatus?.({
        tone: next.trace[0].tone,
        message: `${next.trace[0].stage} · ${next.trace[0].detail}`,
      });
    }
  };

  const handleEmit = () => {
    const res = engine.log(selectedLogger, selectedLevel, messageInput);
    sync(res.snapshot);
  };

  const handleBlast = () => {
    sync(engine.blast(selectedLogger, selectedLevel, 6));
  };

  const handleLookupLogger = (name: string) => {
    setSelectedLogger(name);
    engine.getLogger(name);
    sync(engine.getSnapshot());
  };

  const handleSetLoggerLevel = (name: string, level: LogLevel) => {
    sync(engine.setLoggerLevel(name, level));
  };

  const handleConsumeNext = () => {
    sync(engine.consumeNext());
  };

  const handleDrainAll = () => {
    sync(engine.drainAll());
  };

  const handleFormatterChange = (f: FormatterType) => {
    sync(engine.setFormatter(f));
  };

  const handleToggleSink = (sink: 'console' | 'file') => {
    sync(engine.toggleSink(sink));
  };

  const activeLogger = snap.loggers.find((l) => l.name === selectedLogger) ?? snap.loggers[0];

  return (
    <div className="space-y-4">
      {/* 1. PRODUCER BAR (EMIT / BLAST + FORMATTER) */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-2.5">
          <input
            type="text"
            value={messageInput}
            onChange={(e) => setMessageInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleEmit();
            }}
            placeholder="Log message payload..."
            aria-label="Log message payload"
            className={inputVariants({ size: 'sm', className: 'flex-1 min-w-0' })}
          />

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleEmit}
              className={buttonVariants({ variant: 'primary', size: 'sm' })}
            >
              <Send size={12} />
              <span>Emit Log</span>
            </button>
            <button
              type="button"
              onClick={handleBlast}
              className={buttonVariants({ variant: 'accent', size: 'sm' })}
            >
              <Zap size={12} />
              <span>Blast ×6</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <TextField type="label" size="sm" as="span">
              Level
            </TextField>
            <div className={segmentedGroupVariants()}>
              {ALL_LOG_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  data-active={selectedLevel === lvl ? 'true' : 'false'}
                  onClick={() => setSelectedLevel(lvl)}
                  className={filterTabVariants({ size: 'xs' })}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <TextField type="label" size="sm" as="span">
              Formatter
            </TextField>
            <div className={segmentedGroupVariants()}>
              {(['TEXT', 'JSON'] as FormatterType[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  data-active={snap.formatter === f ? 'true' : 'false'}
                  onClick={() => handleFormatterChange(f)}
                  className={filterTabVariants({ size: 'xs' })}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 2. FLYWEIGHT LOGGER REGISTRY + BOUNDED ASYNC APPENDER */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Flyweight LoggerFactory Registry (6 cols) */}
        <div className="lg:col-span-6 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <TextField type="label" size="sm" as="span" className="text-[var(--ink-primary)]">
              LoggerFactory · Flyweight Cache
            </TextField>
            <TextField type="small" as="span">
              Active: {activeLogger.name} ({activeLogger.instanceId})
            </TextField>
          </div>

          <div className="space-y-2">
            {snap.loggers.map((lg) => {
              const isSelected = lg.name === selectedLogger;
              return (
                <div
                  key={lg.name}
                  className={panelVariants({
                    variant: isSelected ? 'callout' : 'default',
                    className: 'px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2',
                  })}
                >
                  <button
                    type="button"
                    onClick={() => handleLookupLogger(lg.name)}
                    className={buttonVariants({
                      variant: 'ghost',
                      size: 'xs',
                      className: 'px-0 py-0 h-auto normal-case tracking-normal justify-start hover:bg-transparent',
                    })}
                    title={`Call LoggerFactory.getLogger("${lg.name}")`}
                  >
                    <span className={tagVariants({ variant: isSelected ? 'active' : 'default', className: 'px-1.5 py-0 text-[10px]' })}>
                      {lg.instanceId}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[var(--ink-primary)]">
                      {lg.name}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--ink-subtle)]">
                      hits:{lg.lookupCount}
                    </span>
                  </button>

                  <div className="flex flex-wrap items-center gap-1">
                    {ALL_LOG_LEVELS.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        data-active={lg.minLevel === lvl ? 'true' : 'false'}
                        onClick={() => handleSetLoggerLevel(lg.name, lvl)}
                        className={filterTabVariants({
                          size: 'xs',
                          className: 'px-1.5 py-0.5 text-[9px]',
                        })}
                        title={`Override ${lg.name} minLevel to ${lvl}`}
                      >
                        {lvl[0]}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Bounded AsyncAppender Queue (6 cols) */}
        <div className="lg:col-span-6 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-1.5">
                <Layers size={13} className="text-[var(--accent)]" aria-hidden="true" />
                <TextField type="label" size="sm" as="span" className="text-[var(--ink-primary)]">
                  AsyncAppender · ArrayBlockingQueue
                </TextField>
              </div>
              <span className={badgeVariants({ variant: snap.queue.length >= snap.queueCapacity ? 'destructive' : 'outline', size: 'xs' })}>
                {snap.queue.length}/{snap.queueCapacity}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {Array.from({ length: snap.queueCapacity }).map((_, idx) => {
                const msg = snap.queue[idx];
                return (
                  <div
                    key={idx}
                    className={panelVariants({
                      variant: msg
                        ? msg.level === 'ERROR' || msg.level === 'FATAL'
                          ? 'status-error'
                          : msg.level === 'WARN'
                            ? 'status-warning'
                            : 'status-info'
                        : 'inset',
                      className: 'p-2 min-h-[58px] flex flex-col justify-between gap-1',
                    })}
                  >
                    {msg ? (
                      <>
                        <span className={badgeVariants({ variant: LEVEL_BADGE_VARIANT[msg.level], size: 'xs', className: 'self-start px-1 py-0 text-[8px]' })}>
                          {msg.level}
                        </span>
                        <span className="font-mono text-[9px] text-[var(--ink-secondary)] truncate">
                          {msg.loggerName.replace('Service', '')}
                        </span>
                      </>
                    ) : (
                      <span className="font-mono text-[10px] text-[var(--ink-subtle)] m-auto">—</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={handleConsumeNext}
              disabled={snap.queue.length === 0}
              className={buttonVariants({ variant: 'secondary', size: 'xs', className: 'flex-1' })}
            >
              <Play size={11} />
              <span>Consume Next</span>
            </button>
            <button
              type="button"
              onClick={handleDrainAll}
              disabled={snap.queue.length === 0}
              className={buttonVariants({ variant: 'primary', size: 'xs', className: 'flex-1' })}
            >
              <span>Graceful close() Drain</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3. OUTPUT SINKS (CONSOLE APPENDER + FILE APPENDER) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* ConsoleAppender */}
        <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col">
          <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Terminal size={12} className="text-[var(--ink-primary)]" aria-hidden="true" />
              <TextField type="label" size="sm" as="span">
                ConsoleAppender (stdout/stderr)
              </TextField>
            </div>
            <button
              type="button"
              onClick={() => handleToggleSink('console')}
              className={buttonVariants({
                variant: snap.consoleEnabled ? 'secondary' : 'outline',
                size: 'xs',
              })}
            >
              {snap.consoleEnabled ? 'On' : 'Off'}
            </button>
          </div>
          <div className="max-h-36 overflow-y-auto divide-y divide-[var(--border-subtle)] font-mono text-[10px] bg-[var(--bg-code)]">
            {snap.consoleLines.length === 0 ? (
              <div className="px-3 py-3 text-[var(--ink-subtle)]">
                Waiting for worker flush...
              </div>
            ) : (
              snap.consoleLines.slice(0, 10).map((line) => (
                <div key={line.id} className="px-3 py-1.5 break-all text-[var(--ink-secondary)]">
                  {line.formatted}
                </div>
              ))
            )}
          </div>
        </div>

        {/* FileAppender */}
        <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col">
          <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <FileText size={12} className="text-[var(--ink-primary)]" aria-hidden="true" />
              <TextField type="label" size="sm" as="span">
                FileAppender (app.log)
              </TextField>
            </div>
            <button
              type="button"
              onClick={() => handleToggleSink('file')}
              className={buttonVariants({
                variant: snap.fileEnabled ? 'secondary' : 'outline',
                size: 'xs',
              })}
            >
              {snap.fileEnabled ? 'On' : 'Off'}
            </button>
          </div>
          <div className="max-h-36 overflow-y-auto divide-y divide-[var(--border-subtle)] font-mono text-[10px] bg-[var(--bg-code)]">
            {snap.fileLines.length === 0 ? (
              <div className="px-3 py-3 text-[var(--ink-subtle)]">
                Waiting for worker flush...
              </div>
            ) : (
              snap.fileLines.slice(0, 10).map((line) => (
                <div key={line.id} className="px-3 py-1.5 break-all text-[var(--ink-secondary)]">
                  {line.formatted}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 4. METRICS & PIPELINE TRACE */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">Emitted</TextField>
          <span className="font-mono text-lg font-semibold text-[var(--ink-primary)] tabular-nums">{snap.metrics.emitted}</span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">Fast Dropped</TextField>
          <span className="font-mono text-lg font-semibold text-[#8c6409] dark:text-[#e3b962] tabular-nums">{snap.metrics.fastDropped}</span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">Queue Dropped</TextField>
          <span className="font-mono text-lg font-semibold text-[var(--brand-rose)] tabular-nums">{snap.metrics.queueDropped}</span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">Written</TextField>
          <span className="font-mono text-lg font-semibold text-[var(--brand-emerald)] tabular-nums">{snap.metrics.written}</span>
        </div>
      </div>

      <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] flex items-center justify-between">
          <TextField type="label" size="sm" as="span">Pipeline Trace</TextField>
          <TextField type="small" as="span">{snap.trace.length} events</TextField>
        </div>
        <div className="max-h-32 overflow-y-auto divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
          {snap.trace.slice(0, 8).map((t) => (
            <div key={t.id} className="px-3.5 py-1.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5">
              <span className="font-semibold text-[var(--ink-subtle)] shrink-0 sm:w-20">{t.stage}</span>
              <span className={`${EVENT_TONE_CLASS[t.tone]} break-words`}>{t.detail}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
